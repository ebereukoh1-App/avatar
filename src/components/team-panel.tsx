"use client";

import { useEffect, useState, type FormEvent } from "react";
import { requestJson } from "@/lib/workspace/client";
import type { CompanyRole, InviteRole, MemberInfo } from "@/lib/tenancy/types";
import { canManageMember } from "@/lib/tenancy/roles";

export function TeamPanel({
  actorRole,
  actorId,
  onRefresh,
}: {
  actorRole: CompanyRole;
  actorId: string;
  onRefresh: () => Promise<void>;
}) {
  const [members, setMembers] = useState<MemberInfo[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("employee");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    requestJson<MemberInfo[]>("/api/members")
      .then(setMembers)
      .catch((e) => setError(e.message));
  }, []);
  async function reload() {
    await onRefresh();
    setMembers(await requestJson<MemberInfo[]>("/api/members"));
  }
  async function change(member: MemberInfo, role?: InviteRole) {
    const warning =
      !role || role === "viewer"
        ? " Their Gmail connection in Avatar will be deleted and pending actions cancelled. An email already being sent cannot be recalled."
        : role === "admin"
          ? " Admins can manage company details and Employee/Viewer access, but not other admins or the owner."
          : " They can edit shared memory and connect their own tools.";
    if (
      !window.confirm(
        `${role ? `Change ${member.email} from ${member.role} to ${role}` : `Remove ${member.email} from this company`}?${warning}`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await requestJson("/api/members", role ? "PATCH" : "DELETE", {
        userId: member.userId,
        ...(role ? { role, expectedRole: member.role } : {}),
      });
      setNotice(
        role ? `${member.name} is now ${role}.` : `${member.name} was removed.`,
      );
      await reload();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update this member.",
      );
      // A role may have changed in another tab. Refresh before the next edit.
      await reload().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  async function invite(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setToken("");
    try {
      const result = await requestJson<{ token: string }>(
        "/api/members",
        "POST",
        { email, role },
      );
      setToken(result.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not invite employee.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-2xl py-8 md:py-12">
      <p className="eyebrow">
        {actorRole === "owner" ? "Owner" : "Admin"} controls
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Your team.</h1>
      <p className="mt-3 text-sm leading-6 text-black/60">
        Employees share company memory. Their chats, Gmail accounts, and email
        approvals are private, including from admins. Owners appoint admins;
        admins manage Employee and Viewer access and company details.
      </p>
      <div
        className="mt-5 grid gap-3 text-xs leading-5 sm:grid-cols-2"
        aria-label="Company roles"
      >
        <p className="rounded-xl bg-white p-4">
          <strong className="block text-sm">Owner</strong>Manages the team and
          company details, edits memory and approves their own actions.
        </p>
        <p className="rounded-xl bg-white p-4">
          <strong className="block text-sm">Admin</strong>Manages company
          details and Employee/Viewer access. Cannot change the owner or other
          admins.
        </p>
        <p className="rounded-xl bg-white p-4">
          <strong className="block text-sm">Employee</strong>Uses and edits
          shared memory, connects their Gmail and approves their own actions.
        </p>
        <p className="rounded-xl bg-white p-4">
          <strong className="block text-sm">Viewer</strong>Reads company memory
          and chats privately. Cannot change memory, connect Gmail or approve
          actions.
        </p>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 text-sm text-green-800">
          {notice}
        </p>
      )}
      <button
        type="button"
        className="secondary-button mt-5"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await reload();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not refresh team.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Refresh team
      </button>
      <div className="mt-7 space-y-3">
        {members.map((member) => (
          <div
            key={member.userId}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-white p-4"
          >
            <div>
              <p className="text-sm font-medium">{member.name}</p>
              <p className="text-xs text-black/60">
                {member.email} · {member.role}
              </p>
            </div>
            {member.userId !== actorId &&
            canManageMember(actorRole, member.role) ? (
              <MemberControls
                key={`${member.userId}:${member.role}:${actorRole}`}
                member={member}
                owner={actorRole === "owner"}
                busy={busy}
                onChange={(role) => change(member, role)}
              />
            ) : (
              <span className="text-xs text-black/50">
                {member.role === "owner"
                  ? "Owner protected"
                  : member.userId === actorId
                    ? "Your account"
                    : "Owner-managed"}
              </span>
            )}
          </div>
        ))}
      </div>
      <form
        onSubmit={invite}
        className="mt-7 rounded-2xl border border-black/10 bg-white p-5"
      >
        <label className="field-label" htmlFor="employee-email">
          Invite a team member
        </label>
        <input
          id="employee-email"
          type="email"
          required
          className="field"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setToken("");
          }}
          placeholder="colleague@company.com"
          maxLength={254}
          disabled={busy}
        />
        <label className="field-label mt-4" htmlFor="employee-role">
          Access level
        </label>
        <select
          id="employee-role"
          className="field"
          value={role}
          disabled={busy}
          onChange={(event) => {
            setRole(event.target.value as InviteRole);
            setToken("");
          }}
        >
          {actorRole === "owner" && (
            <option value="admin">Admin — team and company management</option>
          )}
          <option value="employee">
            Employee — memory and approved actions
          </option>
          <option value="viewer">Viewer — read-only company access</option>
        </select>
        <p className="mt-2 text-xs leading-5 text-black/55">
          {role === "admin"
            ? "Can manage company details and Employee/Viewer access. Cannot access another person’s chats, mailbox or approvals."
            : role === "viewer"
              ? "Can ask questions and read internal company memory. Cannot change it or use connected tools."
              : "Can add and edit company memory, connect their own Gmail and review their own email actions."}{" "}
          This role is saved with the invitation. An invitation does not change
          an existing member’s role.
        </p>
        <button disabled={busy} className="primary-button mt-4">
          Create invitation code
        </button>
        {token && (
          <div role="status" className="mt-5 rounded-xl bg-[#e8ece3] p-4">
            <p className="text-sm font-medium">
              Invitation for {email} · {role}
            </p>
            <input
              aria-label="Invitation code"
              className="field mt-3 font-mono text-xs"
              value={token}
              readOnly
              onFocus={(e) => e.target.select()}
            />
            <p className="mt-3 text-xs leading-5">
              Copy and share this code privately. It can be used once, within 24
              hours, by an account with this email. Avatar has not sent an
              invitation email. This is a local prototype; invite only people
              you trust.
            </p>
          </div>
        )}
      </form>
    </div>
  );
}

function MemberControls({
  member,
  owner,
  busy,
  onChange,
}: {
  member: MemberInfo;
  owner: boolean;
  busy: boolean;
  onChange: (role?: InviteRole) => Promise<void>;
}) {
  const [role, setRole] = useState(member.role as InviteRole);
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <select
        aria-label={`Role for ${member.email}`}
        className="field w-auto flex-1"
        value={role}
        disabled={busy}
        onChange={(e) => setRole(e.target.value as InviteRole)}
      >
        {owner && <option value="admin">Admin</option>}
        <option value="employee">Employee</option>
        <option value="viewer">Viewer</option>
      </select>
      <button
        type="button"
        className="primary-button"
        disabled={busy || role === member.role}
        onClick={() => void onChange(role)}
      >
        Save role
      </button>
      <button
        type="button"
        className="secondary-button"
        disabled={busy}
        onClick={() => void onChange()}
      >
        Remove
      </button>
    </div>
  );
}
