import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { createEmailVerificationToken } from "better-auth/api";
import { createAvatarAuth } from "../src/lib/auth/config.ts";
import {
  accountMail,
  AccountMailQueue,
  configuredAccountMailSender,
  type AccountMail,
} from "../src/lib/auth/mail.ts";
import {
  handleAvatarAuth,
  verifyAccount,
  requireVerifiedAccount,
} from "../src/lib/auth/http.ts";

const origin = "http://localhost:3000";
const email = "recovery@example.test";
const password = "test-only-strong-password-123";
function req(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return new Request(`${origin}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, ...headers },
    body: JSON.stringify(body),
  });
}
async function fixture(t: TestContext, rateLimit = false) {
  const dir = mkdtempSync(join(tmpdir(), "avatar-recovery-"));
  const path = join(dir, "auth.sqlite");
  const secret = randomBytes(48).toString("base64url");
  const messages: AccountMail[] = [];
  const service = await createAvatarAuth(
    path,
    secret,
    origin,
    rateLimit,
    async (mail) => {
      messages.push(mail);
    },
  );
  const db = new DatabaseSync(path);
  t.after(() => {
    service.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const call = (
    path: string,
    body: unknown,
    headers?: Record<string, string>,
  ) =>
    handleAvatarAuth(
      req(`/api/auth${path}`, body, headers),
      async () => service,
    );
  const signup = () =>
    call("/sign-up/email", { email, password, name: "Fictional employee" });
  const verify = (token: string) =>
    verifyAccount(req("/api/account/verify", { token }), async () => service);
  function token(kind: string) {
    const mail = messages.findLast((value) => value.subject.startsWith(kind));
    assert.ok(mail);
    const link = new URL(mail.text.match(/http[^\s]+/)![0]);
    assert.equal(link.search, "");
    return new URLSearchParams(link.hash.slice(1)).get("token")!;
  }
  const ageQueue = () =>
    db.exec("UPDATE avatar_account_mail SET createdAt=createdAt-61000");
  return {
    service,
    secret,
    db,
    messages,
    call,
    signup,
    verify,
    token,
    ageQueue,
  };
}

test("verification requires mailbox proof and never automatically creates a session", async (t) => {
  const f = await fixture(t);
  const signup = await f.signup();
  assert.equal(signup.status, 200);
  assert.equal(signup.headers.getSetCookie().length, 0);
  assert.equal(
    f.messages.length,
    0,
    "Delivery must not happen inside the public request",
  );
  assert.equal(
    (await f.call("/sign-in/email", { email, password })).status,
    403,
  );
  const stored = JSON.stringify(
    f.db.prepare("SELECT * FROM avatar_account_mail").all(),
  );
  assert.ok(!stored.includes(email));
  assert.ok(!stored.includes("http://localhost"));
  await f.service.mail!.drain();
  assert.equal(f.messages.length, 1);
  const verified = await f.verify(f.token("Verify"));
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.getSetCookie().length, 0);
  assert.equal(
    f.db.prepare("SELECT emailVerified FROM user WHERE email=?").get(email)
      ?.emailVerified,
    1,
  );
  assert.equal(
    (await f.call("/sign-in/email", { email, password })).status,
    200,
  );
  assert.equal(
    f.db.prepare("SELECT payload FROM avatar_account_mail").get()?.payload,
    null,
  );
});

test("reset links expire, are single-use and revoke existing sessions after a valid reset", async (t) => {
  const f = await fixture(t);
  await f.signup();
  await f.service.mail!.drain();
  await f.verify(f.token("Verify"));
  const login = await f.call("/sign-in/email", { email, password });
  const cookie = login.headers
    .getSetCookie()
    .find((value) => value.startsWith("avatar.session_token="))!
    .split(";")[0];
  assert.ok(
    await f.service.auth.api.getSession({
      headers: new Headers({ Cookie: cookie }),
    }),
  );
  f.ageQueue();
  const known = await f.call("/request-password-reset", { email });
  const unknown = await f.call("/request-password-reset", {
    email: "absent@example.test",
  });
  assert.deepEqual(await known.json(), await unknown.json());
  await f.service.mail!.drain();
  const token = f.token("Reset");
  assert.ok(
    !JSON.stringify(f.db.prepare("SELECT * FROM verification").all()).includes(
      token,
    ),
    "Reset identifiers are hashed at rest",
  );
  assert.equal(
    (await f.call("/reset-password", { token, newPassword: "short" })).status,
    400,
  );
  const result = await f.call("/reset-password", {
    token,
    newPassword: "new-test-only-password-456",
  });
  assert.equal(result.status, 200);
  assert.equal(
    await f.service.auth.api.getSession({
      headers: new Headers({ Cookie: cookie }),
    }),
    null,
  );
  assert.equal(
    (await f.call("/reset-password", { token, newPassword: password })).status,
    400,
  );
  assert.equal(
    (await f.call("/sign-in/email", { email, password })).status,
    401,
  );
  assert.equal(
    (
      await f.call("/sign-in/email", {
        email,
        password: "new-test-only-password-456",
      })
    ).status,
    200,
  );
  f.ageQueue();
  await f.call("/request-password-reset", { email });
  await f.service.mail!.drain();
  f.db.exec("UPDATE verification SET expiresAt=0");
  assert.equal(
    (
      await f.call("/reset-password", {
        token: f.token("Reset"),
        newPassword: password,
      })
    ).status,
    400,
  );
});

test("expired/tampered verification links and direct GET verification are rejected", async (t) => {
  const f = await fixture(t);
  await f.signup();
  await f.service.mail!.drain();
  assert.equal((await f.verify(`${f.token("Verify")}x`)).status, 400);
  const expired = await createEmailVerificationToken(
    f.secret,
    email,
    undefined,
    -1,
  );
  assert.equal((await f.verify(expired)).status, 400);
  const direct = await handleAvatarAuth(
    new Request(`${origin}/api/auth/verify-email?token=fake`),
    async () => f.service,
  );
  assert.equal(direct.status, 404);
  const trailing = await handleAvatarAuth(
    new Request(`${origin}/api/auth/verify-email/?token=fake`),
    async () => f.service,
  );
  assert.equal(trailing.status, 404);
  assert.equal(
    f.db.prepare("SELECT emailVerified FROM user WHERE email=?").get(email)
      ?.emailVerified,
    0,
  );
});

test("enabling verification blocks pre-existing unverified sessions at company boundaries", () => {
  assert.throws(() => requireVerifiedAccount(true, false), /Verify your email/);
  assert.doesNotThrow(() => requireVerifiedAccount(true, true));
  assert.doesNotThrow(() => requireVerifiedAccount(false, false));
});

test("link requests are generic, recipient-throttled and cannot choose outbound destinations", async (t) => {
  const f = await fixture(t);
  await f.signup();
  for (let n = 0; n < 5; n++) {
    const known = await f.call("/send-verification-email", {
      email,
      callbackURL: "https://attacker.example/",
    });
    const unknown = await f.call("/send-verification-email", {
      email: "absent@example.test",
    });
    assert.deepEqual(await known.json(), await unknown.json());
  }
  assert.equal(
    f.db.prepare("SELECT count(*) AS n FROM avatar_account_mail").get()?.n,
    1,
  );
  await f.service.mail!.drain();
  assert.ok(!f.messages[0].text.includes("attacker.example"));
  for (let n = 0; n < 3; n++) {
    f.ageQueue();
    await f.call("/send-verification-email", { email });
  }
  assert.equal(
    f.db.prepare("SELECT count(*) AS n FROM avatar_account_mail").get()?.n,
    3,
  );
});

test("cross-origin recovery is blocked and spoofed client IP cannot bypass throttling", async (t) => {
  const f = await fixture(t, true);
  const blocked = await handleAvatarAuth(
    req(
      "/api/auth/request-password-reset",
      { email },
      { Origin: "https://attacker.example" },
    ),
    async () => f.service,
  );
  assert.equal(blocked.status, 403);
  for (let n = 0; n < 6; n++)
    assert.equal(
      (
        await f.call(
          "/request-password-reset",
          { email },
          { "x-avatar-client-ip": `fake-${n}` },
        )
      ).status,
      200,
    );
  assert.equal(
    (
      await f.call(
        "/request-password-reset",
        { email },
        { "x-avatar-client-ip": "different" },
      )
    ).status,
    429,
  );
});

test("account email is opt-in, validates dedicated sender setup and sends only through the fixed provider", async () => {
  assert.equal(
    configuredAccountMailSender({ OPENAI_API_KEY: "unrelated" }),
    undefined,
  );
  assert.throws(
    () =>
      configuredAccountMailSender({ AVATAR_AUTH_EMAIL_PROVIDER: "unknown" }),
    /Unsupported/,
  );
  assert.throws(
    () => configuredAccountMailSender({ AVATAR_AUTH_EMAIL_PROVIDER: "resend" }),
    /key/,
  );
  const env = {
    AVATAR_AUTH_EMAIL_PROVIDER: "resend",
    AVATAR_AUTH_EMAIL_API_KEY: "fake-key",
    AVATAR_AUTH_EMAIL_FROM: "accounts@avatar.example",
    AVATAR_AUTH_EMAIL_REPLY_TO: "support@avatar.example",
  };
  assert.throws(
    () =>
      configuredAccountMailSender({
        ...env,
        AVATAR_AUTH_EMAIL_FROM: "user@gmail.com",
      }),
    /sender domain/,
  );
  let calls = 0;
  const sender = configuredAccountMailSender(env, async (url, init) => {
    calls++;
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(init?.redirect, "error");
    assert.equal(
      new Headers(init?.headers).get("Idempotency-Key"),
      "stable-id",
    );
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.to, [email]);
    assert.equal(body.from, "Avatar <accounts@avatar.example>");
    assert.equal(body.reply_to, "support@avatar.example");
    return Response.json({ id: "fake-message" });
  })!;
  await sender(accountMail("reset", email, "fake-token", origin), "stable-id");
  assert.equal(calls, 1);
  const failed = configuredAccountMailSender(env, async () =>
    Response.json({ secret: "DO_NOT_RETURN" }, { status: 500 }),
  )!;
  await assert.rejects(
    () => failed(accountMail("verify", email, "fake-token", origin), "key"),
    /not accepted/,
  );
});

test("mail queue retries the same idempotency key, persists jobs and scrubs expired/terminal payloads", async () => {
  const db = new DatabaseSync(":memory:");
  const secret = randomBytes(48).toString("base64url");
  const keys: string[] = [];
  const sender = async (_mail: AccountMail, key: string) => {
    keys.push(key);
    if (keys.length === 1) throw new Error("mock timeout");
  };
  let queue = new AccountMailQueue(db, secret, origin, sender);
  try {
    queue.enqueue("reset", email, "fake-token");
    await queue.drain();
    assert.equal(
      db.prepare("SELECT status FROM avatar_account_mail").get()?.status,
      "pending",
    );
    db.exec("UPDATE avatar_account_mail SET nextAt=0,status='sending'");
    queue.stop();
    queue = new AccountMailQueue(db, secret, origin, sender);
    await Promise.all([queue.drain(), queue.drain()]);
    assert.equal(keys.length, 2);
    assert.equal(keys[0], keys[1]);
    assert.equal(
      db.prepare("SELECT payload FROM avatar_account_mail").get()?.payload,
      null,
    );
    queue.enqueue("verify", "other@example.test", "second-token");
    db.exec(
      "UPDATE avatar_account_mail SET expiresAt=0 WHERE status='pending'",
    );
    await queue.drain();
    assert.equal(keys.length, 2);
    assert.equal(
      db
        .prepare(
          "SELECT payload FROM avatar_account_mail WHERE status='expired'",
        )
        .get()?.payload,
      null,
    );
    queue.stop();
    let failedAttempts = 0;
    queue = new AccountMailQueue(db, secret, origin, async () => {
      failedAttempts++;
      throw new Error("mock rejection");
    });
    queue.enqueue("reset", "failure@example.test", "failure-token");
    for (let attempt = 0; attempt < 4; attempt++) {
      db.exec("UPDATE avatar_account_mail SET nextAt=0 WHERE status='pending'");
      await queue.drain();
    }
    assert.equal(failedAttempts, 3);
    assert.deepEqual(
      {
        ...db
          .prepare(
            "SELECT attempts,payload FROM avatar_account_mail WHERE status='failed'",
          )
          .get(),
      },
      { attempts: 3, payload: null },
    );
  } finally {
    queue.stop();
    db.close();
  }
});

test("account email links reject hostile origins, header injection and invalid tokens", () => {
  for (const badOrigin of [
    "http://public.example",
    "https://user:password@example.test",
    "https://example.test/path",
    "https://example.test/?x=1",
  ])
    assert.throws(() => accountMail("reset", email, "safe-token", badOrigin));
  assert.throws(() =>
    accountMail(
      "reset",
      "victim@example.test\r\nBcc: attacker@example.test",
      "safe-token",
      origin,
    ),
  );
  for (const token of [
    "",
    "a&redirect=https://attacker.example",
    "x".repeat(4097),
  ])
    assert.throws(() => accountMail("verify", email, token, origin));
});
