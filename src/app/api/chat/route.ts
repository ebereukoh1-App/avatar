import {
  AvatarModelError,
  getAvatarModelStatus,
  streamAvatarReply,
  type AvatarMessage,
} from "@/lib/ai/avatar-model-gateway";

const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARACTERS = 8_000;
const MAX_CONVERSATION_CHARACTERS = 50_000;

function parseMessages(value: unknown): AvatarMessage[] | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_MESSAGES
  ) {
    return null;
  }

  const messages: AvatarMessage[] = [];
  let totalCharacters = 0;

  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      return null;
    }

    const role = "role" in item ? item.role : undefined;
    const content = "content" in item ? item.content : undefined;

    if (
      (role !== "user" && role !== "assistant") ||
      typeof content !== "string"
    ) {
      return null;
    }

    const trimmedContent = content.trim();

    if (
      trimmedContent.length === 0 ||
      trimmedContent.length > MAX_MESSAGE_CHARACTERS
    ) {
      return null;
    }

    totalCharacters += trimmedContent.length;

    if (totalCharacters > MAX_CONVERSATION_CHARACTERS) {
      return null;
    }

    messages.push({ role, content: trimmedContent });
  }

  if (messages.at(-1)?.role !== "user") {
    return null;
  }

  return messages;
}

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function modelErrorResponse(error: AvatarModelError) {
  const statusByCode: Record<AvatarModelError["code"], number> = {
    not_configured: 503,
    authentication: 503,
    rate_limit: 429,
    timeout: 504,
    request_rejected: 502,
    upstream: 502,
  };

  return errorResponse(error.message, statusByCode[error.code]);
}

export function GET() {
  return Response.json(getAvatarModelStatus(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);

  if (contentLength > 100_000) {
    return errorResponse("The conversation is too large.", 413);
  }

  if (
    process.env.NODE_ENV === "production" &&
    process.env.AVATAR_ENABLE_UNAUTHENTICATED_CHAT !== "true"
  ) {
    return errorResponse(
      "Chat is disabled until company authentication is configured.",
      403,
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return errorResponse("The request body must be valid JSON.", 400);
  }

  const messages = parseMessages(
    typeof payload === "object" && payload !== null && "messages" in payload
      ? payload.messages
      : undefined,
  );

  if (!messages) {
    return errorResponse("The conversation format is invalid.", 400);
  }

  try {
    const stream = streamAvatarReply(messages, request.signal);
    const firstEvent = await stream.next();

    if (firstEvent.done) {
      throw new AvatarModelError(
        "upstream",
        "Avatar returned an empty model response.",
      );
    }

    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          function processEvent(event: typeof firstEvent.value) {
            if (event.type === "text-delta") {
              controller.enqueue(encoder.encode(event.delta));
            } else {
              console.info("Avatar model request completed", {
                model: event.model,
                responseId: event.responseId,
                usage: event.usage,
              });
            }
          }

          processEvent(firstEvent.value);

          for await (const event of stream) {
            processEvent(event);
          }

          controller.close();
        } catch (error) {
          controller.error(error);
        }
      },
    });

    return new Response(body, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Avatar model request failed", {
      name: error instanceof Error ? error.name : "UnknownError",
      code: error instanceof AvatarModelError ? error.code : undefined,
    });

    return error instanceof AvatarModelError
      ? modelErrorResponse(error)
      : errorResponse(
          "Avatar could not reach the model. Please try again.",
          502,
        );
  }
}
