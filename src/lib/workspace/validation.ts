import type { CompanyProfile } from "./types.ts";

export class WorkspaceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "WorkspaceError";
    this.status = status;
  }
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WorkspaceError("Please send a JSON object.");
  }
  return value as Record<string, unknown>;
}

export function textField(
  value: unknown,
  label: string,
  max: number,
  optional = false,
) {
  if (
    typeof value !== "string" ||
    (!optional && !value.trim()) ||
    value.length > max
  ) {
    throw new WorkspaceError(
      `${label} must be ${optional ? "at most" : "between 1 and"} ${max.toLocaleString()} characters.`,
    );
  }
  return value.trim();
}

export function parseProfile(value: unknown): CompanyProfile {
  const fields = object(value);
  const timezone = textField(fields.timezone, "Timezone", 80);
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone }).format();
  } catch {
    throw new WorkspaceError(
      "Choose a valid timezone, such as Africa/Nairobi.",
    );
  }
  return {
    name: textField(fields.name, "Company name", 100),
    description: textField(
      fields.description,
      "Company description",
      2_000,
      true,
    ),
    timezone,
  };
}

export function parseNote(value: unknown) {
  const fields = object(value);
  return {
    title: textField(fields.title, "Title", 120),
    content: textField(fields.content, "Note", 8_000),
  };
}

export function parseChat(value: unknown) {
  const fields = object(value);
  const conversationId =
    fields.conversationId == null
      ? undefined
      : textField(fields.conversationId, "Conversation ID", 36);
  if (conversationId && !/^[a-f0-9-]{36}$/.test(conversationId)) {
    throw new WorkspaceError("Invalid conversation ID.");
  }
  return {
    conversationId,
    message: textField(fields.message, "Message", 8_000),
  };
}
