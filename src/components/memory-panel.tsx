"use client";

import { useState, type FormEvent } from "react";
import { requestJson } from "@/lib/workspace/client";
import type { MemoryNote } from "@/lib/workspace/types";
import type { KnowledgeSource } from "@/lib/knowledge/types";
import { KnowledgePanel } from "./knowledge-panel";

function NoteEditor({
  note,
  onSaved,
  onCancel,
}: {
  note?: MemoryNote;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [content, setContent] = useState(note?.content ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestJson(
        note ? `/api/memory/${note.id}` : "/api/memory",
        note ? "PUT" : "POST",
        { title, content },
      );
      await onSaved();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save note.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!note) return;
    setBusy(true);
    setError("");
    try {
      await requestJson(`/api/memory/${note.id}`, "DELETE");
      await onSaved();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not delete note.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={save}
      className="space-y-4 rounded-2xl border border-black/10 bg-white p-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">
          {note ? "Edit memory" : "Add a memory"}
        </h2>
        <span className="rounded-full bg-[#eeeee8] px-2 py-1 text-[10px] font-medium tracking-wide uppercase">
          Internal only
        </span>
      </div>
      <div>
        <label className="field-label" htmlFor="note-title">
          Title
        </label>
        <input
          id="note-title"
          className="field"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          required
          placeholder="e.g. Weekly team check-in"
          disabled={busy}
        />
      </div>
      <div>
        <label className="field-label" htmlFor="note-content">
          Knowledge to remember
        </label>
        <textarea
          id="note-content"
          className="field min-h-56"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={8000}
          rows={10}
          required
          placeholder="Paste a policy, process, team note, or useful company facts. Be specific."
          disabled={busy}
        />
        <p className="mt-1 text-xs text-black/50">
          {content.length.toLocaleString()}/8,000 characters · Plain text
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          className="primary-button"
          disabled={busy || !title.trim() || !content.trim()}
        >
          {busy ? "Saving…" : "Save memory"}
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
        {note && (
          <button
            type="button"
            className="ml-auto text-xs text-red-800 underline"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete note
          </button>
        )}
      </div>
      {confirmDelete && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5"
          role="alert"
        >
          <p>
            Delete this note permanently? Existing chat answers are kept, but
            future replies will no longer retrieve this note.
          </p>
          <div className="mt-2 flex gap-4">
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy}
              className="font-semibold text-red-800 underline"
            >
              Confirm delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={busy}
              className="underline"
            >
              Keep note
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

export function MemoryPanel({
  notes,
  onRefresh,
  sources,
  focusSource,
  readOnly = false,
}: {
  notes: MemoryNote[];
  onRefresh: () => Promise<void>;
  sources: KnowledgeSource[];
  focusSource?: string | null;
  readOnly?: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const filtered = notes.filter((note) =>
    `${note.title} ${note.content}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <div className="mx-auto max-w-5xl py-6 md:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">A shared source of context</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            Company memory
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-black/60">
            Build company knowledge from documents, websites, and quick notes.
            Avatar selects relevant excerpts when employees ask questions.
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setEditing("new");
              setNotice("");
            }}
          >
            + Write a note
          </button>
        )}
      </div>
      <div className="mt-5 flex flex-wrap gap-2 text-xs text-black/65">
        <span className="rounded-full border border-black/10 bg-white px-3 py-1.5">
          {notes.length} / 100 quick notes
        </span>
        <span className="rounded-full border border-black/10 bg-white px-3 py-1.5">
          Saved on this Mac
        </span>
        <span className="rounded-full border border-black/10 bg-white px-3 py-1.5">
          No customer access
        </span>
      </div>
      <p className="mt-3 text-xs leading-5 text-black/55">
        Relevant excerpts are sent to OpenAI during chat. Imports are reviewed
        before use. Use non-sensitive information in this local prototype.
      </p>
      {readOnly && (
        <p className="mt-4 rounded-xl bg-[#e8ece3] p-4 text-sm" role="status">
          Viewer access · You can read company memory and ask Avatar questions.
          Only owners and employees can add, change or remove sources.
        </p>
      )}
      <KnowledgePanel
        sources={sources}
        onRefresh={onRefresh}
        focusSource={focusSource}
        readOnly={readOnly}
      />
      <h2 className="mt-10 border-t border-black/10 pt-7 text-lg font-semibold">
        Quick notes
      </h2>
      {notice && (
        <p role="status" className="mt-4 text-sm text-emerald-800">
          {notice}
        </p>
      )}
      <div className={`mt-6 grid gap-5 ${editing ? "xl:grid-cols-2" : ""}`}>
        <div>
          <label className="sr-only" htmlFor="memory-search">
            Search memory
          </label>
          <input
            id="memory-search"
            type="search"
            className="field bg-white"
            placeholder="Search your notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mt-4 grid gap-3">
            {filtered.map((note) => (
              <button
                key={note.id}
                type="button"
                className={`rounded-xl border bg-white p-4 text-left transition hover:border-black/30 ${editing === note.id ? "border-black/45" : "border-black/10"}`}
                onClick={() => {
                  setEditing(note.id);
                  setNotice("");
                }}
              >
                <span className="font-medium">{note.title}</span>
                <span className="mt-2 line-clamp-2 block text-sm leading-6 text-black/60">
                  {note.content}
                </span>
                <span className="mt-3 block text-[11px] text-black/50">
                  Updated {new Date(note.updatedAt).toLocaleDateString()} ·{" "}
                  {readOnly ? "Read note" : "Edit note"} →
                </span>
              </button>
            ))}
            {!filtered.length && (
              <div className="rounded-2xl border border-dashed border-black/20 p-8 text-center">
                <p className="font-medium">
                  {search
                    ? "No matching notes"
                    : "Start with something Avatar should know."}
                </p>
                <p className="mt-2 text-sm leading-6 text-black/55">
                  {search
                    ? "Try a different word, or clear your search."
                    : "A team routine, a company policy, or a description of how you work."}
                </p>
              </div>
            )}
          </div>
        </div>
        {editing && !readOnly && (
          <NoteEditor
            key={editing}
            note={notes.find((note) => note.id === editing)}
            onCancel={() => setEditing(null)}
            onSaved={async () => {
              await onRefresh();
              setEditing(null);
              setNotice("Company memory updated.");
            }}
          />
        )}
        {editing && readOnly && (
          <section
            className="rounded-2xl border border-black/10 bg-white p-5"
            aria-label="Read memory note"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">
                {notes.find((note) => note.id === editing)?.title}
              </h2>
              <button
                className="secondary-button"
                onClick={() => setEditing(null)}
              >
                Close
              </button>
            </div>
            <p className="mt-4 text-sm leading-6 break-words whitespace-pre-wrap">
              {notes.find((note) => note.id === editing)?.content}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
