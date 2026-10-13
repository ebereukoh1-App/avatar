import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { DatabaseSync } from "node:sqlite";

export async function createAvatarAuth(
  path: string,
  secret: string,
  origin: string,
  rateLimit = true,
) {
  const database = new DatabaseSync(path, { timeout: 5000 });
  database.exec("PRAGMA journal_mode=WAL");
  const auth = betterAuth({
    appName: "Avatar",
    secret,
    baseURL: origin,
    database,
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
      cookieCache: { enabled: false },
    },
    advanced: {
      cookiePrefix: "avatar",
      useSecureCookies: origin.startsWith("https:"),
      ipAddress: { ipAddressHeaders: ["x-avatar-client-ip"] },
    },
    rateLimit: {
      enabled: rateLimit,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 6 },
        "/sign-up/email": { window: 60, max: 6 },
      },
    },
    // No reset or email-change flows until a verified transactional-email service exists.
    disabledPaths: [
      "/request-password-reset",
      "/reset-password",
      "/change-email",
      "/delete-user",
    ],
    logger: { disabled: true },
  });
  const migrations = await getMigrations(auth.options);
  await migrations.runMigrations();
  return { auth, close: () => database.close() };
}
