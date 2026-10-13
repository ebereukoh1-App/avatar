"use client";

import { useEffect, useRef, useState } from "react";
import { requestJson } from "@/lib/workspace/client";
import {
  AUDIT_CATEGORIES,
  AUDIT_EVENTS,
  type AuditEntry,
  type AuditPage,
  type AuditQuery,
} from "@/lib/tenancy/audit";

export function AuditPanel({ timezone }: { timezone: string }) {
  const [category, setCategory] = useState<AuditQuery["category"]>("All");
  const [page, setPage] = useState<AuditPage>({
    entries: [],
    nextCursor: null,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const version = useRef(0);
  useEffect(() => {
    const current = ++version.current;
    requestJson<AuditPage>(`/api/audit?${new URLSearchParams({ category })}`)
      .then((result) => {
        if (current === version.current) setPage(result);
      })
      .catch((e) => {
        if (current === version.current) {
          setPage({ entries: [], nextCursor: null });
          setError(e.message);
        }
      })
      .finally(() => {
        if (current === version.current) setBusy(false);
      });
    return () => {
      version.current = current + 1;
    };
  }, [category, refresh]);
  function reload(next = category) {
    setBusy(true);
    setError("");
    setPage({ entries: [], nextCursor: null });
    setCategory(next);
    setRefresh((value) => value + 1);
  }
  async function older() {
    if (!page.nextCursor) return;
    setBusy(true);
    setError("");
    const current = version.current;
    try {
      const result = await requestJson<AuditPage>(
        `/api/audit?${new URLSearchParams({ category, before: String(page.nextCursor) })}`,
      );
      if (current === version.current)
        setPage((previous) => ({
          entries: [...previous.entries, ...result.entries],
          nextCursor: result.nextCursor,
        }));
    } catch (e) {
      if (current === version.current) {
        // Clear stale privileged data if authorization was revoked.
        setPage({ entries: [], nextCursor: null });
        setError(
          e instanceof Error ? e.message : "Could not load audit history.",
        );
      }
    } finally {
      if (current === version.current) setBusy(false);
    }
  }
  return (
    <section className="mx-auto max-w-3xl py-8 md:py-12">
      <p className="eyebrow">Owner and admin controls · Read only</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        Audit history.
      </h1>
      <p className="mt-3 text-sm leading-6 text-black/60">
        See who changed company details, team access and shared memory. Gmail
        activity shown here is yours only; other employees’ mail and approvals
        remain private.
      </p>
      <div className="mt-5 rounded-xl border border-black/10 bg-white p-4 text-xs leading-5 text-black/60">
        No email bodies, recipients, document text, search terms or credentials
        are included. Memory and Gmail reads have paired Started and
        Completed/Failed/Unchanged records. A Started record without an outcome
        may mean work is still running or was interrupted; verify before
        retrying. Older activity may not have been logged. This local history is
        not tamper-proof.
      </div>
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="min-w-44">
          <label className="field-label" htmlFor="audit-category">
            Activity
          </label>
          <select
            id="audit-category"
            className="field"
            value={category}
            disabled={busy}
            onChange={(e) => reload(e.target.value as AuditQuery["category"])}
          >
            {AUDIT_CATEGORIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </div>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={() => reload()}
        >
          Refresh history
        </button>
        <p className="pb-2 text-xs text-black/50">Newest first · {timezone}</p>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-800">
          {error}
        </p>
      )}
      {busy && (
        <p role="status" className="mt-5 text-sm text-black/60">
          Loading audit history…
        </p>
      )}
      {!busy && !error && !page.entries.length && (
        <p className="mt-6 rounded-xl bg-white p-5 text-sm text-black/60">
          No recorded activity in this category yet.
        </p>
      )}
      <ol className="mt-6 space-y-3" aria-label="Audit events">
        {page.entries.map((entry) => (
          <AuditRow key={entry.id} entry={entry} timezone={timezone} />
        ))}
      </ol>
      {page.nextCursor && (
        <button
          className="secondary-button mt-5"
          disabled={busy}
          onClick={() => void older()}
        >
          Load older activity
        </button>
      )}
    </section>
  );
}

function AuditRow({
  entry,
  timezone,
}: {
  entry: AuditEntry;
  timezone: string;
}) {
  const [category, label] = AUDIT_EVENTS[entry.event];
  const detail = entry.details;
  return (
    <li className="rounded-xl border border-black/10 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {label}
          {detail.phase && (
            <span className="ml-2 rounded bg-black/5 px-2 py-1 text-xs font-normal capitalize">
              {detail.phase}
            </span>
          )}
        </p>
        <span className="text-xs text-black/50">
          {category} · #{entry.id}
        </span>
      </div>
      <p className="mt-2 text-xs text-black/60">
        {entry.actorName} ·{" "}
        <time dateTime={entry.at}>
          {new Date(entry.at).toLocaleString("en-GB", { timeZone: timezone })}
        </time>
      </p>
      {detail.role && (
        <p className="mt-2 text-xs">
          {detail.previousRole
            ? `${detail.previousRole} → ${detail.role}`
            : `Role: ${detail.role}`}
        </p>
      )}
      {detail.reason && (
        <p className="mt-2 text-xs text-black/60">
          Reason: {detail.reason.replaceAll("_", " ")}
        </p>
      )}
      <details className="mt-3 text-xs text-black/50">
        <summary className="cursor-pointer">Record references</summary>
        <dl className="mt-2 space-y-1 break-all">
          <div>
            <dt className="inline">Actor: </dt>
            <dd className="inline">{entry.actorId ?? "System"}</dd>
          </div>
          {entry.actionId && (
            <div>
              <dt className="inline">Action: </dt>
              <dd className="inline">{entry.actionId}</dd>
            </div>
          )}
          {Object.entries(detail)
            .filter(([key]) => key.endsWith("Id"))
            .map(([key, value]) => (
              <div key={key}>
                <dt className="inline">{key}: </dt>
                <dd className="inline">{value}</dd>
              </div>
            ))}
        </dl>
      </details>
    </li>
  );
}
