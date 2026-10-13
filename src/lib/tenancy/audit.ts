import { WorkspaceError } from "../workspace/validation.ts";

// Explicit visibility: new/unknown events stay hidden until reviewed here.
export const AUDIT_EVENTS = {
  "company.created": ["Company", "Company created"],
  "company.updated": ["Company", "Company details updated"],
  "member.invited": ["Team", "Team invitation created"],
  "member.joined": ["Team", "Member joined"],
  "member.removed": ["Team", "Member removed"],
  "member.role_changed": ["Team", "Member role changed"],
  "memory.note_saved": ["Memory", "Save memory note"],
  "memory.note_removed": ["Memory", "Remove memory note"],
  "memory.import_started": ["Memory", "Start import"],
  "memory.import_completed": ["Memory", "Extract source for review"],
  "memory.import_failed": ["Memory", "Mark import failed"],
  "memory.source_enabled": ["Memory", "Enable memory source"],
  "memory.source_paused": ["Memory", "Pause memory source"],
  "memory.source_removed": ["Memory", "Remove memory source"],
  "gmail.connected": ["My Gmail", "Gmail connected"],
  "gmail.disconnected": ["My Gmail", "Gmail disconnected"],
  "gmail.search": ["My Gmail", "Search Gmail"],
  "gmail.read": ["My Gmail", "Read Gmail message"],
  "email.proposed": ["My Gmail", "Email proposed for approval"],
  "email.approved_and_claimed": ["My Gmail", "Email approved and send claimed"],
  "email.rejected": ["My Gmail", "Email rejected"],
  "email.cancelled": ["My Gmail", "Pending email cancelled"],
  "email.sent": ["My Gmail", "Gmail accepted email"],
  "email.uncertain": ["My Gmail", "Email outcome uncertain"],
  "email.failed": ["My Gmail", "Email send failed"],
} as const;
export type AuditEvent = keyof typeof AUDIT_EVENTS;
export type MemoryAuditEvent = Extract<AuditEvent, `memory.${string}`>;
export type AuditOperationEvent =
  MemoryAuditEvent | "gmail.read" | "gmail.search";
export type AuditCategory = (typeof AUDIT_EVENTS)[AuditEvent][0];
export type AuditQuery = { category: "All" | AuditCategory; before?: number };
export type AuditEntry = {
  id: number;
  event: AuditEvent;
  at: string;
  actorId: string | null;
  actorName: string;
  actionId: string | null;
  details: Record<string, string>;
};
export type AuditPage = { entries: AuditEntry[]; nextCursor: number | null };
export const AUDIT_PAGE_SIZE = 25;
export const AUDIT_CATEGORIES = [
  "All",
  "Company",
  "Team",
  "Memory",
  "My Gmail",
] as const;

export function parseAuditQuery(params: URLSearchParams): AuditQuery {
  if (
    [...params.keys()].some((key) => !["category", "before"].includes(key)) ||
    [...params.keys()].some((key) => params.getAll(key).length !== 1)
  )
    throw new WorkspaceError("Invalid audit filters.");
  const category = params.get("category") ?? "All";
  if (!AUDIT_CATEGORIES.some((value) => value === category))
    throw new WorkspaceError("Invalid audit category.");
  const cursor = params.get("before");
  if (
    cursor !== null &&
    (!/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))
  )
    throw new WorkspaceError("Invalid audit cursor.");
  return {
    category: category as AuditQuery["category"],
    ...(cursor ? { before: Number(cursor) } : {}),
  };
}

// Applied on both writes and reads, including historical rows. Never pass
// arbitrary provider responses, request bodies, URLs, titles or search terms.
export function safeAuditDetails(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const values = input as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const key of [
    "targetId",
    "sourceId",
    "noteId",
    "operationId",
    "invitationId",
    "initiatorId",
  ]) {
    const value = values[key];
    if (typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value))
      result[key] = value;
  }
  for (const key of ["role", "previousRole"]) {
    const value = values[key];
    if (
      typeof value === "string" &&
      ["owner", "admin", "employee", "viewer"].includes(value)
    )
      result[key] = value;
  }
  if (
    ["started", "completed", "failed", "unchanged"].includes(
      String(values.phase),
    )
  )
    result.phase = String(values.phase);
  if (
    ["access_revoked", "gmail_disconnected", "process_interrupted"].includes(
      String(values.reason),
    )
  )
    result.reason = String(values.reason);
  return result;
}
