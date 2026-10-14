import "server-only";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createAvatarAuth } from "./config";
import { configuredAccountMailSender } from "./mail";

export function dataDirectory() {
  const directory = join(process.cwd(), ".avatar-data");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return directory;
}

export function localSecrets(): { auth: string; connectors: string } {
  const path = join(dataDirectory(), "secrets.json");
  try {
    writeFileSync(
      path,
      JSON.stringify({
        auth: randomBytes(48).toString("base64url"),
        connectors: randomBytes(32).toString("base64"),
      }),
      { mode: 0o600, flag: "wx" },
    );
  } catch (error) {
    if (!(
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "EEXIST"
    ))
      throw error;
  }
  const secrets = JSON.parse(readFileSync(path, "utf8"));
  if (
    typeof secrets.auth !== "string" ||
    secrets.auth.length < 32 ||
    typeof secrets.connectors !== "string" ||
    Buffer.from(secrets.connectors, "base64").length !== 32
  )
    throw new Error("Invalid local secrets configuration");
  return secrets;
}

export function appOrigin() {
  // Keep this prototype loopback-only. Public deployment needs verified email and infrastructure review.
  return "http://localhost:3000";
}

const runtime = globalThis as typeof globalThis & {
  avatarAuth?: ReturnType<typeof createAvatarAuth>;
};
export function getAuthService() {
  runtime.avatarAuth ??= createAvatarAuth(
    join(dataDirectory(), "auth.sqlite"),
    localSecrets().auth,
    appOrigin(),
    true,
    configuredAccountMailSender(process.env),
  ).then((service) => {
    service.mail?.start();
    return service;
  });
  return runtime.avatarAuth;
}
export function getAuth() {
  return getAuthService().then(({ auth }) => auth);
}
