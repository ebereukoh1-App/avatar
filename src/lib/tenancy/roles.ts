import { WorkspaceError } from "../workspace/validation.ts";
import type { CompanyRole, InviteRole } from "./types.ts";

export function canManageTeam(role: CompanyRole) {
  return role === "owner" || role === "admin";
}

export function canManageMember(actor: CompanyRole, target: CompanyRole) {
  return (
    target !== "owner" &&
    (actor === "owner" || (actor === "admin" && target !== "admin"))
  );
}

export function canAssignRole(actor: CompanyRole, role: InviteRole) {
  return actor === "owner" || (actor === "admin" && role !== "admin");
}

export function parseAssignableRole(value: unknown): InviteRole {
  if (value === "admin" || value === "employee" || value === "viewer")
    return value;
  throw new WorkspaceError("Choose Admin, Employee or Viewer.");
}

export function parseInviteRole(value: unknown): InviteRole {
  // Existing clients and invitations continue to create employees.
  if (value === undefined) return "employee";
  return parseAssignableRole(value);
}
