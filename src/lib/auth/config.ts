import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { DatabaseSync } from "node:sqlite";
import {
  AccountMailQueue,
  RESET_SECONDS,
  VERIFICATION_SECONDS,
  type AccountMailSender,
} from "./mail.ts";

export async function createAvatarAuth(
  path: string,
  secret: string,
  origin: string,
  rateLimit = true,
  sender?: AccountMailSender,
) {
  const database = new DatabaseSync(path, { timeout: 5000 });
  database.exec("PRAGMA journal_mode=WAL");
  let mail: AccountMailQueue | undefined;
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
      requireEmailVerification: Boolean(sender),
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: RESET_SECONDS,
      ...(sender
        ? {
            sendResetPassword: async ({
              user,
              token,
            }: {
              user: { email: string };
              token: string;
            }) => {
              mail!.enqueue("reset", user.email, token);
            },
          }
        : {}),
    },
    verification: { storeIdentifier: "hashed" },
    emailVerification: sender
      ? {
          expiresIn: VERIFICATION_SECONDS,
          sendOnSignUp: true,
          sendOnSignIn: false,
          autoSignInAfterVerification: false,
          sendVerificationEmail: async ({ user, token }) => {
            mail!.enqueue("verify", user.email, token);
          },
        }
      : undefined,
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
        "/request-password-reset": { window: 60, max: 6 },
        "/send-verification-email": { window: 60, max: 6 },
        "/reset-password": { window: 60, max: 6 },
        "/verify-email": { window: 60, max: 10 },
      },
    },
    disabledPaths: [
      ...(!sender
        ? [
            "/request-password-reset",
            "/reset-password",
            "/send-verification-email",
            "/verify-email",
          ]
        : []),
      "/change-email",
      "/delete-user",
    ],
    logger: { disabled: true },
  });
  const migrations = await getMigrations(auth.options);
  await migrations.runMigrations();
  if (sender) mail = new AccountMailQueue(database, secret, origin, sender);
  return {
    auth,
    mail,
    emailVerificationRequired: Boolean(sender),
    close: () => {
      mail?.stop();
      database.close();
    },
  };
}
