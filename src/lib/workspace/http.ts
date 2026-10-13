import { WorkspaceError } from "./validation.ts";

// Defense in depth for a local-only prototype, NOT a replacement for user authentication.
export function requireLocalWorkspace(
  request: Request,
  environment = process.env.NODE_ENV,
  oauthReturn = false,
) {
  if (environment === "production")
    throw new WorkspaceError(
      "This local prototype is disabled in production pending hosted security, email verification, and account recovery setup.",
      403,
    );
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    throw new WorkspaceError(
      "Avatar's prototype is only available on localhost.",
      403,
    );
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== url.origin) ||
    (!oauthReturn && request.headers.get("sec-fetch-site") === "cross-site")
  )
    throw new WorkspaceError("Cross-site requests are not allowed.", 403);
}

export async function readJson(request: Request): Promise<unknown> {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new WorkspaceError("Send application/json.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new WorkspaceError("The request body is missing.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 40_000) {
        await reader.cancel();
        throw new WorkspaceError("The request is too large.", 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (error instanceof WorkspaceError) throw error;
    throw new WorkspaceError("The request body must be valid JSON.");
  } finally {
    reader.releaseLock();
  }
}

export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function localRoute(
  request: Request,
  action: () => unknown | Promise<unknown>,
) {
  try {
    requireLocalWorkspace(request);
    return json(await action());
  } catch (error) {
    if (error instanceof WorkspaceError)
      return json({ error: error.message }, error.status);
    console.error("Avatar workspace request failed", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return json(
      {
        error:
          "Avatar could not save or load workspace data. Please try again.",
      },
      500,
    );
  }
}
