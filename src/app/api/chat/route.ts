import OpenAI from "openai";
import type { Responses } from "openai/resources/responses/responses";

const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARACTERS = 8_000;
const MAX_CONVERSATION_CHARACTERS = 50_000;

const AVATAR_INSTRUCTIONS = `You are Avatar, a shared internal company assistant.

Help employees find information, coordinate work, and prepare or carry out approved actions through connected company tools.

For this early product version:
- You have no company memory or connected tools unless the conversation explicitly provides that information.
- Never claim that an email was sent, a booking was made, data was changed, or any other action was completed unless a tool result proves it.
- Clearly distinguish a proposed action from a completed action.
- Ask a concise clarifying question when essential context is missing.
- Treat company and customer data as confidential.
- Keep responses concise, practical, and easy to act on.`;

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

function parseMessages(value: unknown): ChatMessage[] | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_MESSAGES
  ) {
    return null;
  }

  const messages: ChatMessage[] = [];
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

  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return errorResponse(
      "Avatar's model is not configured yet. Add OPENAI_API_KEY to .env.local.",
      503,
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

  const input: Responses.ResponseInput = messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));

  try {
    const client = new OpenAI({ apiKey });
    const stream = await client.responses.create({
      model: process.env.OPENAI_MODEL?.trim() || "gpt-6-luna",
      instructions: AVATAR_INSTRUCTIONS,
      input,
      reasoning: { effort: "low" },
      max_output_tokens: 1_200,
      store: false,
      stream: true,
    });

    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const event of stream) {
            if (event.type === "response.output_text.delta") {
              controller.enqueue(encoder.encode(event.delta));
            }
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
    const status = error instanceof OpenAI.APIError ? error.status : undefined;

    console.error("Avatar model request failed", {
      name: error instanceof Error ? error.name : "UnknownError",
      status,
    });

    return errorResponse(
      status === 401
        ? "The configured OpenAI API key was rejected."
        : "Avatar could not reach the model. Please try again.",
      status === 401 ? 503 : 502,
    );
  }
}
