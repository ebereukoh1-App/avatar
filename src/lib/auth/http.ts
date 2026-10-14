import type { createAvatarAuth } from "./config.ts";
import { json, readJson, requireLocalWorkspace } from "../workspace/http.ts";
import { object, textField, WorkspaceError } from "../workspace/validation.ts";
import { emailAddress } from "../connectors/validation.ts";

type AuthService = Awaited<ReturnType<typeof createAvatarAuth>>;
export function accountEmailStatus(required: boolean) {
  return { enabled: required, verificationRequired: required };
}
export function requireVerifiedAccount(required: boolean, verified: boolean) {
  if (required && !verified)
    throw new WorkspaceError(
      "Verify your email before opening a company. Open Account help to request a link.",
      403,
    );
}
function safeResponse(error: unknown) {
  return json(
    {
      error:
        error instanceof WorkspaceError
          ? error.message
          : "Account access is unavailable. Please try again.",
    },
    error instanceof WorkspaceError ? error.status : 503,
  );
}
function authHeaders(request: Request) {
  const headers = new Headers(request.headers);
  headers.set("x-avatar-client-ip", "127.0.0.1");
  headers.delete("content-length");
  return headers;
}
function privateResponse(response: Response) {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

export async function handleAvatarAuth(
  request: Request,
  service: () => Promise<AuthService>,
) {
  try {
    requireLocalWorkspace(request);
    const url = new URL(request.url);
    const endpoint = url.pathname
      .replace(/^\/api\/auth/, "")
      .replace(/\/+$/, "");
    // Issued links never put tokens in server URLs, and opening a link never
    // verifies an account automatically (mail scanners can follow links).
    if (endpoint === "/verify-email" || endpoint.startsWith("/reset-password/"))
      return json(
        { error: "Use the Avatar account link from your email." },
        404,
      );
    const sending = [
      "/send-verification-email",
      "/request-password-reset",
    ].includes(endpoint);
    const headers = authHeaders(request);
    let body: Record<string, unknown> | undefined;
    if (request.method === "POST") body = object(await readJson(request));
    if (sending && body) {
      body = { email: emailAddress(body.email) };
      // Account recovery is not tied to whichever user happens to be signed in.
      headers.delete("cookie");
    }
    if (endpoint === "/reset-password" && url.search)
      throw new WorkspaceError(
        "Submit the reset link through the account form.",
      );
    const authService = await service();
    const response = await authService.auth.handler(
      new Request(url, {
        method: request.method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
    if (
      sending &&
      authService.emailVerificationRequired &&
      response.status !== 429
    ) {
      // Valid addresses get the same public response whether an account exists,
      // is verified, is throttled per-recipient, or delivery needs operator help.
      return json({
        status: true,
        message:
          "If an eligible account exists, an email will arrive shortly. Wait at least a minute before requesting another link.",
      });
    }
    return privateResponse(response);
  } catch (error) {
    return safeResponse(error);
  }
}

export async function verifyAccount(
  request: Request,
  service: () => Promise<AuthService>,
) {
  try {
    requireLocalWorkspace(request);
    const authService = await service();
    if (!authService.emailVerificationRequired)
      throw new WorkspaceError("Account email is not configured yet.", 503);
    const token = textField(
      object(await readJson(request)).token,
      "Verification token",
      4096,
    );
    if (!/^[a-zA-Z0-9._-]+$/.test(token))
      throw new WorkspaceError("Invalid verification link.");
    const url = new URL("/api/auth/verify-email", request.url);
    url.searchParams.set("token", token);
    const headers = authHeaders(request);
    headers.delete("cookie");
    const result = await authService.auth.handler(
      new Request(url, { headers }),
    );
    if (result.status === 429)
      return json({ error: "Too many attempts. Please wait a minute." }, 429);
    if (!result.ok)
      return json(
        {
          error:
            "This verification link is invalid or expired. Request a new one.",
        },
        400,
      );
    return json({ verified: true });
  } catch (error) {
    return safeResponse(error);
  }
}
