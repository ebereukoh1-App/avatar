import { WorkspaceError } from "../workspace/validation.ts";
import type { InviteRole } from "./types.ts";

export function parseInviteRole(value: unknown): InviteRole {
  // Existing clients and invitations continue to create employees.
  if (value === undefined) return "employee";
  if (value === "employee" || value === "viewer") return value;
  throw new WorkspaceError("Choose Employee or Viewer for the invitation.");
}
