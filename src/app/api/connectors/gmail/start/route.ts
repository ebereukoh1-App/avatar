import { createHash, randomBytes } from "node:crypto";
import { protectedRoute } from "@/lib/tenancy/server";
import { googleConfig } from "@/lib/connectors/server";
import { GMAIL_SCOPES } from "@/lib/connectors/gmail";
export function POST(request: Request) {
  return protectedRoute(
    request,
    ({ registry, companyId, viewer, sessionId }) => {
      registry.requireContributor(companyId, viewer.id);
      const config = googleConfig();
      const verifier = randomBytes(32).toString("base64url");
      const state = registry.createOAuthState(
        companyId,
        viewer.id,
        sessionId,
        verifier,
      );
      const params = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: "code",
        scope: GMAIL_SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent select_account",
        state,
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
        code_challenge_method: "S256",
      });
      return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` };
    },
  );
}
