import { appOrigin } from "@/lib/auth/server";
import { exchangeGoogleCode, gmailProfile } from "@/lib/connectors/gmail";
import { googleConfig } from "@/lib/connectors/server";
import { requireViewer, tenantStore } from "@/lib/tenancy/server";
import { WorkspaceError } from "@/lib/workspace/validation";
export async function GET(request: Request) {
  let companyId: string | undefined;
  let status = "failed";
  try {
    const { viewer, sessionId } = await requireViewer(request, true);
    const params = new URL(request.url).searchParams;
    const state = params.get("state");
    if (!state || state.length > 100)
      throw new WorkspaceError("Invalid OAuth state.");
    const pending = tenantStore().consumeOAuthState(
      state,
      viewer.id,
      sessionId,
    );
    companyId = pending.companyId;
    if (params.has("error")) status = "denied";
    else {
      const code = params.get("code");
      if (!code || code.length > 4096)
        throw new WorkspaceError("Missing authorization code.");
      const tokens = await exchangeGoogleCode(
        googleConfig(),
        code,
        pending.verifier,
      );
      const email = await gmailProfile(tokens.accessToken);
      tenantStore().connect(companyId, viewer.id, email, tokens);
      status = "connected";
    }
  } catch {
    /* Never expose authorization codes, token payloads, or provider errors. */
  }
  const url = new URL(appOrigin());
  url.searchParams.set("gmail", status);
  url.searchParams.set("view", "gmail");
  if (companyId) url.searchParams.set("company", companyId);
  return new Response(null, {
    status: 303,
    headers: {
      Location: url.toString(),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
