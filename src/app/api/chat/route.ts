import {
  AvatarModelError,
  getAvatarModelStatus,
  streamAvatarReply,
} from "@/lib/ai/avatar-model-gateway";
import {
  json,
  localRoute,
  readJson,
  requireLocalWorkspace,
} from "@/lib/workspace/http";
import { boundedHistory, retrieveNotes } from "@/lib/workspace/retrieval";
import { workspaceStore } from "@/lib/workspace/server";
import type { ChatEvent } from "@/lib/workspace/types";
import { parseChat, WorkspaceError } from "@/lib/workspace/validation";

export function GET(request: Request) {
  return localRoute(request, getAvatarModelStatus);
}

export async function POST(request: Request) {
  try {
    requireLocalWorkspace(request);
    const { message, conversationId } = parseChat(await readJson(request));
    if (!getAvatarModelStatus().configured)
      return json(
        { error: "Avatar's personal OpenAI connection is not configured." },
        503,
      );
    const store = workspaceStore();
    const turn = store.beginTurn(message, conversationId);
    const snapshot = store.snapshot();
    const history = boundedHistory(turn.messages);
    const query = history
      .filter((item) => item.role === "user")
      .slice(-2)
      .map((item) => item.content)
      .join("\n");
    const notes = retrieveNotes(snapshot.notes, query);
    const sources = notes.map(({ id, title, updatedAt }) => ({
      id,
      title,
      updatedAt,
    }));
    const abort = new AbortController();
    const signal = AbortSignal.any([
      request.signal,
      abort.signal,
      AbortSignal.timeout(55_000),
    ]);
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        let disconnected = false;
        function emit(event: ChatEvent) {
          if (!disconnected) {
            try {
              controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
            } catch {
              disconnected = true;
              abort.abort();
            }
          }
        }
        emit({
          type: "started",
          conversationId: turn.conversationId,
          userMessage: turn.userMessage,
          sources,
        });
        try {
          let content = "";
          let completed = false;
          for await (const event of streamAvatarReply(history, signal, {
            profile: snapshot.profile,
            notes,
          })) {
            if (event.type === "text-delta") {
              content += event.delta;
              emit({ type: "delta", text: event.delta });
            } else {
              completed = true;
              console.info("Avatar model request completed", {
                model: event.model,
                responseId: event.responseId,
                usage: event.usage,
              });
            }
          }
          if (!completed || !content.trim() || signal.aborted)
            throw new Error("Incomplete reply");
          const saved = store.finishTurn(
            turn.conversationId,
            turn.lease,
            content,
            sources,
          );
          emit({ type: "completed", message: saved });
        } catch (error) {
          store.failTurn(turn.conversationId, turn.lease);
          console.error("Avatar model request failed", {
            name: error instanceof Error ? error.name : "UnknownError",
            code: error instanceof AvatarModelError ? error.code : undefined,
          });
          emit({
            type: "error",
            message:
              error instanceof AvatarModelError
                ? error.message
                : "The reply was interrupted. Your question is saved; please try again.",
          });
        } finally {
          if (!disconnected) {
            try {
              controller.close();
            } catch {
              /* Reader already closed. */
            }
          }
        }
      },
      cancel() {
        abort.abort();
      },
    });
    return new Response(body, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof WorkspaceError)
      return json({ error: error.message }, error.status);
    return json(
      { error: "Avatar could not start this conversation. Please try again." },
      500,
    );
  }
}
