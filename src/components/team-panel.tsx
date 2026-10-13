"use client";

import { useEffect, useState, type FormEvent } from "react";
import { requestJson } from "@/lib/workspace/client";
import type { InviteRole, MemberInfo } from "@/lib/tenancy/types";

export function TeamPanel() {
  const [members, setMembers] = useState<MemberInfo[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("employee");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    requestJson<MemberInfo[]>("/api/members")
      .then(setMembers)
      .catch((e) => setError(e.message));
  }, []);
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
      <p className="eyebrow">Owner controls</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Your team.</h1>
      <p className="mt-3 text-sm leading-6 text-black/60">
        Employees share company memory. Their chats, Gmail accounts, and email
        approvals are private. Only you can invite and remove employees or edit
        company details.
      </p>
      <div
        className="mt-5 grid gap-3 text-xs leading-5 sm:grid-cols-3"
        aria-label="Company roles"
      >
        <p className="rounded-xl bg-white p-4">
          <strong className="block text-sm">Owner</strong>Manages the team and
          company details, edits memory and approves their own actions.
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
            {member.role !== "owner" && (
              <button
                disabled={busy}
                className="secondary-button"
                onClick={async () => {
                  if (
                    !window.confirm(
                      `Remove ${member.email} from this company? Their Gmail connection and pending actions will be revoked. An email already being sent cannot be recalled.`,
                    )
                  )
                    return;
                  setBusy(true);
                  setError("");
                  try {
                    await requestJson("/api/members", "DELETE", {
                      userId: member.userId,
                    });
                    setMembers(await requestJson("/api/members"));
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not remove employee.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
      <form
        onSubmit={invite}
        className="mt-7 rounded-2xl border border-black/10 bg-white p-5"
      >
        <label className="field-label" htmlFor="employee-email">
          Invite an employee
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
          <option value="employee">
            Employee — memory and approved actions
          </option>
          <option value="viewer">Viewer — read-only company access</option>
        </select>
        <p className="mt-2 text-xs leading-5 text-black/55">
          {role === "viewer"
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
