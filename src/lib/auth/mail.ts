import { createHash, createHmac, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { seal, unseal } from "../connectors/secrets.ts";
import { emailAddress } from "../connectors/validation.ts";

export type AccountMailKind = "verify" | "reset";
export type AccountMail = { to: string; subject: string; text: string };
export type AccountMailSender = (
  mail: AccountMail,
  idempotencyKey: string,
) => Promise<void>;
export const VERIFICATION_SECONDS = 3600;
export const RESET_SECONDS = 900;

export function accountMail(
  kind: AccountMailKind,
  email: string,
  token: string,
  origin: string,
): AccountMail {
  const base = new URL(origin);
  if (
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    base.pathname !== "/" ||
    (base.protocol !== "https:" &&
      !(base.protocol === "http:" && base.hostname === "localhost"))
  )
    throw new Error("Invalid account email origin");
  if (!token || token.length > 4096 || !/^[a-zA-Z0-9._-]+$/.test(token))
    throw new Error("Invalid account email token");
  // URL fragments are not sent in HTTP requests or server access logs. The page
  // removes the fragment and submits the token in a POST body after confirmation.
  const link = new URL(`/account/${kind}`, base);
  link.hash = new URLSearchParams({ token }).toString();
  return {
    to: emailAddress(email),
    subject:
      kind === "verify"
        ? "Verify your email for Avatar"
        : "Reset your password for Avatar",
    text:
      kind === "verify"
        ? `Verify your email address to use Avatar.\n\nOpen this link and select Verify email:\n${link}\n\nThis link expires in 1 hour. It does not sign you in automatically.\n\nIf you did not create or request access to Avatar, ignore this email. Do not share this link.`
        : `A password reset was requested for your Avatar account.\n\nChoose a new password using this link:\n${link}\n\nThis link expires in 15 minutes and can be used once. A successful reset signs out existing sessions.\n\nIf you did not request this, ignore this email; your password is unchanged. Do not share this link.`,
  };
}

// No service is enabled just because an unrelated API key exists. Opt-in and
// dedicated Avatar credentials are both required; malformed setup fails closed.
export function configuredAccountMailSender(
  env: Record<string, string | undefined>,
  fetcher: typeof fetch = fetch,
): AccountMailSender | undefined {
  const provider = env.AVATAR_AUTH_EMAIL_PROVIDER || "disabled";
  if (provider === "disabled") return undefined;
  if (provider !== "resend")
    throw new Error("Unsupported Avatar account email provider");
  const key = env.AVATAR_AUTH_EMAIL_API_KEY;
  if (!key || /\s/.test(key))
    throw new Error("Avatar account email key is missing or invalid");
  const from = emailAddress(env.AVATAR_AUTH_EMAIL_FROM);
  const replyTo = emailAddress(env.AVATAR_AUTH_EMAIL_REPLY_TO);
  if (
    [
      "gmail.com",
      "googlemail.com",
      "outlook.com",
      "hotmail.com",
      "yahoo.com",
    ].includes(from.split("@")[1])
  )
    throw new Error(
      "Use a verified Avatar-owned sender domain, not a personal mailbox domain",
    );
  return async (mail, idempotencyKey) => {
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: `Avatar <${from}>`,
        reply_to: replyTo,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    // Do not retain/log provider bodies; HTTP acceptance is not inbox delivery.
    await response.body?.cancel();
    if (!response.ok)
      throw new Error("Account email delivery was not accepted");
  };
}

export class AccountMailQueue {
  private db: DatabaseSync;
  private key: string;
  private origin: string;
  private sender: AccountMailSender;
  private running = false;
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    db: DatabaseSync,
    secret: string,
    origin: string,
    sender: AccountMailSender,
  ) {
    this.db = db;
    this.key = createHash("sha256")
      .update(`avatar-account-mail:${secret}`)
      .digest("base64");
    this.origin = origin;
    this.sender = sender;
    db.exec(`CREATE TABLE IF NOT EXISTS avatar_account_mail(id TEXT PRIMARY KEY,recipientHash TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT,status TEXT NOT NULL,createdAt INTEGER NOT NULL,expiresAt INTEGER NOT NULL,nextAt INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS avatar_account_mail_due ON avatar_account_mail(status,nextAt);
      CREATE INDEX IF NOT EXISTS avatar_account_mail_recipient ON avatar_account_mail(recipientHash,createdAt);
      UPDATE avatar_account_mail SET status='pending' WHERE status='sending';`);
  }
  enqueue(kind: AccountMailKind, email: string, token: string) {
    const now = Date.now();
    const mail = accountMail(kind, email, token, this.origin);
    const recipientHash = createHmac("sha256", this.key)
      .update(mail.to.toLowerCase())
      .digest("hex");
    // Silent recipient-wide throttling keeps public responses indistinguishable.
    // Both verification and reset requests share the 60s / three-per-hour budget.
    this.db
      .prepare(
        "DELETE FROM avatar_account_mail WHERE createdAt<? AND status NOT IN ('pending','sending')",
      )
      .run(now - 86400_000);
    const id = randomUUID();
    // One guarded INSERT is atomic and also works inside Better Auth's sign-up
    // transaction. A nested BEGIN would silently prevent sign-up email delivery.
    this.db
      .prepare(
        "INSERT INTO avatar_account_mail(id,recipientHash,kind,payload,status,createdAt,expiresAt,nextAt) SELECT ?,?,?,?,'pending',?,?,? WHERE (SELECT count(*) FROM avatar_account_mail WHERE recipientHash=? AND createdAt>?)<3 AND NOT EXISTS(SELECT 1 FROM avatar_account_mail WHERE recipientHash=? AND createdAt>?)",
      )
      .run(
        id,
        recipientHash,
        kind,
        seal(mail, this.key, id),
        now,
        now + (kind === "reset" ? RESET_SECONDS : VERIFICATION_SECONDS) * 1000,
        now,
        recipientHash,
        now - 3600_000,
        recipientHash,
        now - 60_000,
      );
  }
  start() {
    if (this.timer) return;
    // Delivery is independent of the public request, so provider latency does
    // not reveal which email addresses exist. Pending jobs survive a restart.
    this.timer = setInterval(() => {
      void this.drain().catch(() => {});
    }, 1000);
    this.timer.unref();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
  async drain() {
    if (this.running) return;
    this.running = true;
    try {
      this.db
        .prepare(
          "UPDATE avatar_account_mail SET status='expired',payload=NULL WHERE expiresAt<=? AND status IN ('pending','sending')",
        )
        .run(Date.now());
      const jobs = this.db
        .prepare(
          "SELECT id,payload,attempts FROM avatar_account_mail WHERE status='pending' AND nextAt<=? ORDER BY createdAt LIMIT 5",
        )
        .all(Date.now());
      for (const job of jobs) {
        if (
          !this.db
            .prepare(
              "UPDATE avatar_account_mail SET status='sending',attempts=attempts+1 WHERE id=? AND status='pending' AND expiresAt>?",
            )
            .run(job.id, Date.now()).changes
        )
          continue;
        try {
          await this.sender(
            unseal<AccountMail>(String(job.payload), this.key, String(job.id)),
            `avatar-account-${job.id}`,
          );
          this.db
            .prepare(
              "UPDATE avatar_account_mail SET status='accepted',payload=NULL WHERE id=?",
            )
            .run(job.id);
        } catch {
          const final = Number(job.attempts) >= 2;
          this.db
            .prepare(
              "UPDATE avatar_account_mail SET status=?,payload=CASE WHEN ? THEN NULL ELSE payload END,nextAt=? WHERE id=?",
            )
            .run(
              final ? "failed" : "pending",
              Number(final),
              Date.now() + 30_000 * (Number(job.attempts) + 1),
              job.id,
            );
        }
      }
    } finally {
      this.running = false;
    }
  }
}
