import "server-only";
import { appOrigin } from "../auth/server";
import { tenantStore } from "../tenancy/server";
import { WorkspaceError } from "../workspace/validation";
import { GmailClient, type GoogleConfig } from "./gmail";
export function googleConfigured() {
  return Boolean(
    process.env.AVATAR_GOOGLE_CLIENT_ID?.trim() &&
    process.env.AVATAR_GOOGLE_CLIENT_SECRET?.trim(),
  );
}
export function googleConfig(): GoogleConfig {
  if (!googleConfigured())
    throw new WorkspaceError(
      "Gmail needs Avatar's own Google OAuth client ID and secret. Follow docs/GMAIL-SETUP.md; do not reuse another company's credentials.",
      503,
    );
  return {
    clientId: process.env.AVATAR_GOOGLE_CLIENT_ID!.trim(),
    clientSecret: process.env.AVATAR_GOOGLE_CLIENT_SECRET!.trim(),
    redirectUri: `${appOrigin()}/api/connectors/gmail/callback`,
  };
}
export function gmailClient(companyId: string, userId: string) {
  return new GmailClient(tenantStore(), companyId, userId, googleConfig());
}
