import { randomUUID } from "node:crypto";
import { WorkspaceError } from "../workspace/validation.ts";
import { emailAddress, parseEmail } from "./validation.ts";
import type { TenantStore } from "../tenancy/store.ts";
import type { EmailAction, EmailDraft, GmailTokens } from "../tenancy/types.ts";

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
];
export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};
type Fetcher = typeof fetch;
export type GmailMessage = {
  id: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  text: string;
};
type Payload = {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: Payload[];
};

export class GmailRequestError extends WorkspaceError {
  uncertain: boolean;
  constructor(uncertain: boolean) {
    super(
      uncertain
        ? "Gmail's send outcome is unknown. Check Gmail Sent before doing anything else. Avatar will not resend this action."
        : "Gmail rejected the request. Check the connection and permissions.",
      502,
    );
    this.uncertain = uncertain;
  }
}

async function providerJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new GmailRequestError(response.status >= 500);
  const reader = response.body?.getReader();
  if (!reader) throw new GmailRequestError(true);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 500_000) {
        await reader.cancel();
        throw new WorkspaceError(
          "This Gmail message is too large for the prototype.",
          413,
        );
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
  } finally {
    reader.releaseLock();
  }
}

export async function exchangeGoogleCode(
  config: GoogleConfig,
  code: string,
  verifier: string,
  fetcher: Fetcher = fetch,
): Promise<GmailTokens> {
  const response = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: verifier,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  const token = await providerJson<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope: string;
  }>(response);
  if (
    !token.access_token ||
    !token.refresh_token ||
    !Number.isFinite(token.expires_in) ||
    token.expires_in <= 0 ||
    !GMAIL_SCOPES.every((scope) => token.scope?.split(" ").includes(scope))
  )
    throw new WorkspaceError(
      "Google did not grant both Gmail permissions and offline access. Reconnect and approve the requested access.",
      403,
    );
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: Date.now() + Math.min(token.expires_in, 3600) * 1000,
  };
}

export async function gmailProfile(
  accessToken: string,
  fetcher: Fetcher = fetch,
) {
  const response = await fetcher(
    "https://gmail.googleapis.com/gmail/v1/users/me/profile",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    },
  );
  const data = await providerJson<{ emailAddress: string }>(response);
  return emailAddress(data.emailAddress);
}

export function encodeEmail(
  sender: string,
  draft: EmailDraft,
  actionId: string = randomUUID(),
) {
  emailAddress(sender);
  draft = parseEmail(draft);
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(actionId))
    throw new WorkspaceError("Invalid email action ID.");
  const body =
    Buffer.from(draft.body, "utf8")
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") ?? "";
  // Fold on Unicode code-point boundaries so encoded words remain valid UTF-8.
  const words: string[] = [];
  let word = "";
  for (const char of draft.subject) {
    if (Buffer.byteLength(word + char) > 42) {
      words.push(word);
      word = "";
    }
    word += char;
  }
  if (word) words.push(word);
  const subject = words
    .map(
      (value) => `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`,
    )
    .join("\r\n ");
  // Message-ID is an audit aid, not a provider idempotency guarantee.
  const mime = [
    `From: ${sender}`,
    `To: ${draft.to}`,
    `Subject: ${subject}`,
    `Message-ID: <avatar-${actionId}@avatar.invalid>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
  return Buffer.from(mime, "utf8").toString("base64url");
}

export class GmailClient {
  private store: TenantStore;
  private companyId: string;
  private userId: string;
  private config: GoogleConfig;
  private fetcher: Fetcher;
  constructor(
    store: TenantStore,
    companyId: string,
    userId: string,
    config: GoogleConfig,
    fetcher: Fetcher = fetch,
  ) {
    this.store = store;
    this.companyId = companyId;
    this.userId = userId;
    this.config = config;
    this.fetcher = fetcher;
  }
  async accessToken(connectionId: string) {
    const tokens = this.store.tokens(this.companyId, this.userId, connectionId);
    if (tokens.expiresAt > Date.now() + 60_000) return tokens.accessToken;
    const response = await this.fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        refresh_token: tokens.refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    const updated = await providerJson<{
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    }>(response);
    if (
      !updated.access_token ||
      !Number.isFinite(updated.expires_in) ||
      updated.expires_in <= 0
    )
      throw new WorkspaceError("Reconnect Gmail to renew access.", 409);
    this.store.updateTokens(this.companyId, this.userId, connectionId, {
      accessToken: updated.access_token,
      refreshToken: updated.refresh_token ?? tokens.refreshToken,
      expiresAt: Date.now() + Math.min(updated.expires_in, 3600) * 1000,
    });
    return updated.access_token;
  }
  private connection() {
    const connection = this.store.connection(this.companyId, this.userId);
    if (!connection)
      throw new WorkspaceError("Connect your Gmail account first.", 409);
    return connection;
  }
  private async get<T>(path: string, connectionId: string) {
    const token = await this.accessToken(connectionId);
    const response = await this.fetcher(
      `https://gmail.googleapis.com/gmail/v1/users/me/${path}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      },
    );
    const result = await providerJson<T>(response);
    this.store.tokens(this.companyId, this.userId, connectionId); // Fail closed if disconnected while reading the response body.
    return result;
  }
  async search(query: string) {
    return this.auditedRead("gmail.search", () => this.searchMessages(query));
  }
  private async auditedRead<T>(
    event: "gmail.search" | "gmail.read",
    operation: () => Promise<T>,
  ): Promise<T> {
    const finish = this.store.beginAuditOperation(
      this.companyId,
      this.userId,
      event,
    );
    let result: T;
    try {
      result = await operation();
    } catch (error) {
      finish("failed");
      throw error;
    }
    finish("completed");
    return result;
  }
  private async searchMessages(query: string) {
    const connection = this.connection();
    const result = await this.get<{ messages?: { id: string }[] }>(
      `messages?${new URLSearchParams({ maxResults: "5", q: query, fields: "messages(id)" })}`,
      connection.id,
    );
    return Promise.all(
      (result.messages ?? []).map(({ id }) =>
        this.read(id, true, connection.id),
      ),
    );
  }
  async read(
    id: string,
    metadata = false,
    connectionId = this.connection().id,
  ): Promise<GmailMessage> {
    return this.auditedRead("gmail.read", () =>
      this.readMessage(id, metadata, connectionId),
    );
  }
  private async readMessage(
    id: string,
    metadata: boolean,
    connectionId: string,
  ): Promise<GmailMessage> {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id))
      throw new WorkspaceError("Invalid Gmail message ID.");
    const message = await this.get<{
      id: string;
      snippet?: string;
      payload?: Payload;
    }>(
      `messages/${id}?${new URLSearchParams({ format: metadata ? "metadata" : "full", fields: "id,snippet,payload(mimeType,headers,body(data),parts(mimeType,body(data),parts(mimeType,body(data))))" })}`,
      connectionId,
    );
    const header = (name: string) =>
      message.payload?.headers
        ?.find((h) => h.name.toLowerCase() === name)
        ?.value.slice(0, 500) ?? "";
    function text(part?: Payload): string {
      if (!part) return "";
      if (part.mimeType === "text/plain" && part.body?.data)
        return Buffer.from(part.body.data, "base64url").toString("utf8");
      return (part.parts ?? []).map((p) => text(p)).join("\n");
    }
    // Never render HTML, follow links, or fetch attachments from inbound mail.
    return {
      id: message.id,
      from: header("from"),
      to: header("to"),
      subject: header("subject"),
      date: header("date"),
      text: (metadata
        ? (message.snippet ?? "")
        : text(message.payload) ||
          message.snippet ||
          "No plain-text body available."
      ).slice(0, 6000),
    };
  }
  async sendApproved(id: string, digest: string): Promise<EmailAction> {
    const pending = this.store.action(this.companyId, this.userId, id);
    // Refresh before claiming; failures here have no email side effect.
    const token = await this.accessToken(pending.connectionId);
    const action = this.store.claimSend(
      this.companyId,
      this.userId,
      id,
      digest,
    );
    try {
      this.store.tokens(this.companyId, this.userId, action.connectionId);
      const response = await this.fetcher(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            raw: encodeEmail(action.sender, action, action.id),
          }),
          signal: AbortSignal.timeout(15000),
          redirect: "error",
        },
      );
      const result = await providerJson<{ id: string }>(response);
      if (!result.id) throw new GmailRequestError(true);
      this.store.finishSend(
        this.companyId,
        this.userId,
        id,
        "sent",
        result.id,
        null,
      );
    } catch (error) {
      const uncertain =
        !(error instanceof GmailRequestError) || error.uncertain;
      this.store.finishSend(
        this.companyId,
        this.userId,
        id,
        uncertain ? "uncertain" : "failed",
        null,
        uncertain
          ? "Outcome unknown. Check Gmail Sent. No automatic resend."
          : "Gmail rejected this send. Reconnect or correct the email before preparing a new action.",
      );
    }
    return this.store.action(this.companyId, this.userId, id);
  }
}
