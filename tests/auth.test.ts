import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createAvatarAuth } from "../src/lib/auth/config.ts";

const origin = "http://localhost:3000";
function request(path: string, body: unknown, cookie?: string) {
  return new Request(`${origin}/api/auth${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "x-avatar-client-ip": "127.0.0.1",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}
test("real auth hashes passwords, validates credentials, persists sessions, rejects tampering, and signs out", async () => {
  const directory = mkdtempSync(join(tmpdir(), "avatar-auth-test-"));
  const path = join(directory, "auth.sqlite");
  const secret = randomBytes(48).toString("base64url");
  let service = await createAvatarAuth(path, secret, origin, false);
  const password = randomBytes(20).toString("base64url"),
    email = "auth-test@example.test";
  try {
    const signup = await service.auth.handler(
      request("/sign-up/email", { email, password, name: "Test employee" }),
    );
    assert.equal(signup.status, 200, await signup.clone().text());
    const cookie = signup.headers
      .getSetCookie()
      .find((value) => value.startsWith("avatar.session_token="))
      ?.split(";")[0];
    assert.ok(cookie);
    assert.ok(
      signup.headers.getSetCookie().some((value) => /httponly/i.test(value)),
    );
    assert.ok(
      signup.headers
        .getSetCookie()
        .some((value) => /samesite=lax/i.test(value)),
    );
    const database = new DatabaseSync(path);
    const saved = database.prepare("SELECT password FROM account").get();
    database.close();
    assert.notEqual(saved?.password, password);
    assert.ok(String(saved?.password).length > 50);
    const session = await service.auth.api.getSession({
      headers: new Headers({ Cookie: cookie }),
    });
    assert.equal(session?.user.email, email);
    assert.equal(
      await service.auth.api.getSession({
        headers: new Headers({ Cookie: "avatar.session_token=forged" }),
      }),
      null,
    );
    const wrong = await service.auth.handler(
      request("/sign-in/email", { email, password: "not-the-right-password" }),
    );
    assert.equal(wrong.status, 401);
    service.close();
    service = await createAvatarAuth(path, secret, origin, false);
    assert.equal(
      (
        await service.auth.api.getSession({
          headers: new Headers({ Cookie: cookie }),
        })
      )?.user.email,
      email,
    );
    const signout = await service.auth.handler(
      request("/sign-out", {}, cookie),
    );
    assert.equal(signout.status, 200);
    assert.equal(
      await service.auth.api.getSession({
        headers: new Headers({ Cookie: cookie }),
      }),
      null,
    );
    const login = await service.auth.handler(
      request("/sign-in/email", { email, password }),
    );
    assert.equal(login.status, 200);
    const duplicate = await service.auth.handler(
      request("/sign-up/email", { email, password, name: "Duplicate" }),
    );
    assert.notEqual(duplicate.status, 200);
    const short = await service.auth.handler(
      request("/sign-up/email", {
        email: "short@example.test",
        password: "short",
        name: "Short",
      }),
    );
    assert.notEqual(short.status, 200);
    const reset = await service.auth.handler(
      request("/request-password-reset", { email }),
    );
    assert.equal(reset.status, 404);
    const crossSite = new Request(`${origin}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://attacker.example",
        Cookie: cookie,
      },
      body: "{}",
    });
    assert.equal((await service.auth.handler(crossSite)).status, 403);
  } finally {
    service.close();
    rmSync(directory, { recursive: true });
  }
});

test("authentication attempts have a persistent local rate limit", async () => {
  const service = await createAvatarAuth(
    ":memory:",
    randomBytes(48).toString("base64url"),
    origin,
    true,
  );
  try {
    for (let i = 0; i < 6; i++)
      assert.equal(
        (
          await service.auth.handler(
            request("/sign-in/email", {
              email: "unknown@example.test",
              password: "wrong-password-test",
            }),
          )
        ).status,
        401,
      );
    assert.equal(
      (
        await service.auth.handler(
          request("/sign-in/email", {
            email: "unknown@example.test",
            password: "wrong-password-test",
          }),
        )
      ).status,
      429,
    );
  } finally {
    service.close();
  }
});
