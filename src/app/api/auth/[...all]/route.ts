import { getAuth } from "@/lib/auth/server";
import { json, readJson, requireLocalWorkspace } from "@/lib/workspace/http";
import { WorkspaceError } from "@/lib/workspace/validation";

async function handler(request: Request) {
  try {
    requireLocalWorkspace(request);
    const headers = new Headers(request.headers);
    // Never trust a browser-supplied IP header for authentication rate limiting.
    headers.set("x-avatar-client-ip", "127.0.0.1");
    headers.delete("content-length");
    const body =
      request.method === "POST"
        ? JSON.stringify(await readJson(request))
        : undefined;
    const response = await (
      await getAuth()
    ).handler(
      new Request(request.url, { method: request.method, headers, body }),
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return json(
      {
        error:
          error instanceof WorkspaceError
            ? error.message
            : "Sign-in is unavailable. Please try again.",
      },
      error instanceof WorkspaceError ? error.status : 503,
    );
  }
}
export const GET = handler;
export const POST = handler;
