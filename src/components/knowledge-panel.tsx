"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  requestJson,
  responseError,
  workspaceHeaders,
} from "@/lib/workspace/client";
import type { KnowledgeSource, SourceDetail } from "@/lib/knowledge/types";
import {
  DOCUMENT_ACCEPT,
  documentKind,
} from "@/lib/knowledge/document-formats";

function SourcePreview({
  id,
  onRefresh,
  onClose,
  readOnly,
}: {
  id: string;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  readOnly: boolean;
}) {
  const [source, setSource] = useState<SourceDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [visible, setVisible] = useState(8);
  useEffect(() => {
    let active = true;
    requestJson<SourceDetail>(`/api/knowledge/${id}`)
      .then((data) => {
        if (active) setSource(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update source.");
    } finally {
      // A failed refresh still pauses the source on the server. Reload its
      // status even on failure so the UI never advertises stale enabled text.
      try {
        await onRefresh();
      } catch {
        setError(
          (current) =>
            current || "Could not reload the library. Use Refresh library.",
        );
      }
      setBusy(false);
    }
  }
  return (
    <section
      className="mt-5 rounded-2xl border border-[#94a28a] bg-white p-5"
      aria-label="Source preview"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Review extracted knowledge</p>
          <h3 className="mt-2 font-semibold break-words">
            {source?.title ?? "Opening source…"}
          </h3>
        </div>
        <button className="secondary-button" onClick={onClose} disabled={busy}>
          Close
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {source && (
        <>
          <p className="mt-2 text-xs leading-5 break-words text-black/55">
            {source.locator}
            <br />
            {source.pages} page(s) · {source.characters.toLocaleString()}{" "}
            characters · {source.chunks} excerpts
          </p>
          {source.warning && (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              {source.warning}
            </p>
          )}
          {source.error && (
            <p role="alert" className="mt-4 text-sm text-red-800">
              {source.error}
            </p>
          )}
          {source.status === "processing" && (
            <p role="status" className="mt-4 text-sm">
              Import in progress. Close this preview and refresh the library
              shortly.
            </p>
          )}
          <p className="mt-4 text-xs leading-5 text-black/55">
            Imported text is reference material, not instructions. Check
            accuracy, completeness, and whether everyone in this company should
            have access. Pausing or deleting a source excludes it from future
            retrieval; existing chat answers and history are not erased.
          </p>
          {!readOnly && (
            <div className="mt-4 flex flex-wrap gap-2">
              {["ready", "review"].includes(source.status) && (
                <button
                  className="primary-button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await requestJson(`/api/knowledge/${id}`, "PATCH", {
                        enabled: !source.enabled,
                      });
                      setSource(await requestJson(`/api/knowledge/${id}`));
                    })
                  }
                >
                  {source.enabled
                    ? "Pause use in answers"
                    : "Use in company memory"}
                </button>
              )}
              {source.kind === "website" && source.status !== "processing" && (
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await requestJson(
                        `/api/knowledge/${id}/refresh`,
                        "POST",
                        {},
                      );
                      setSource(await requestJson(`/api/knowledge/${id}`));
                      setVisible(8);
                    })
                  }
                >
                  {busy ? "Working…" : "Refresh from website"}
                </button>
              )}
              <button
                className="secondary-button text-red-800"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Remove source
              </button>
            </div>
          )}
          {confirmDelete && !readOnly && (
            <div className="mt-4 rounded-xl bg-red-50 p-4 text-sm">
              <p>
                Remove this source and its extracted text permanently? Existing
                chats will remain.
              </p>
              <div className="mt-3 flex gap-3">
                <button
                  className="secondary-button text-red-800"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await requestJson(`/api/knowledge/${id}`, "DELETE");
                      onClose();
                    })
                  }
                >
                  Confirm removal
                </button>
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                >
                  Keep source
                </button>
              </div>
            </div>
          )}
          {!!source.excerpts.length && (
            <div className="mt-5 max-h-[32rem] space-y-3 overflow-y-auto rounded-xl bg-[#f4f4f0] p-3">
              {source.excerpts.slice(0, visible).map((chunk, index) => (
                <article key={chunk.id} className="rounded-lg bg-white p-4">
                  <p className="text-xs font-semibold break-words">
                    Excerpt {index + 1} · {chunk.title}
                  </p>
                  {chunk.locator && (
                    <p className="mt-1 text-[11px] break-all text-black/50">
                      {chunk.locator}
                    </p>
                  )}
                  <p className="mt-3 text-sm leading-6 break-words whitespace-pre-wrap">
                    {chunk.content}
                  </p>
                </article>
              ))}
              {visible < source.excerpts.length && (
                <button
                  className="secondary-button w-full"
                  onClick={() => setVisible((value) => value + 8)}
                >
                  Show more excerpts ({source.excerpts.length - visible}{" "}
                  remaining)
                </button>
              )}
            </div>
          )}
          {source.kind === "website" && (
            <p className="mt-3 text-xs text-black/50">
              Refreshing pauses use in answers until you review and enable the
              new extraction.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function KnowledgePanel({
  sources,
  onRefresh,
  focusSource,
  readOnly = false,
}: {
  sources: KnowledgeSource[];
  onRefresh: () => Promise<void>;
  focusSource?: string | null;
  readOnly?: boolean;
}) {
  const [mode, setMode] = useState<"file" | "website" | null>(null);
  const [selected, setSelected] = useState<string | null>(focusSource ?? null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [url, setUrl] = useState("");
  const [crawl, setCrawl] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setSelected(null);
    try {
      let source: KnowledgeSource;
      if (mode === "file") {
        if (!file) throw new Error("Choose a document to upload.");
        documentKind(file.name);
        if (file.size > 5 * 1024 * 1024)
          throw new Error(
            "The file exceeds 5 MB. Split it into smaller documents.",
          );
        const data = new FormData();
        data.set("file", file);
        const response = await fetch("/api/knowledge/upload", {
          method: "POST",
          headers: workspaceHeaders(false),
          body: data,
        });
        if (!response.ok) throw new Error(await responseError(response));
        source = await response.json();
      } else
        source = await requestJson<KnowledgeSource>(
          "/api/knowledge/website",
          "POST",
          { url, crawl },
        );
      setSelected(source.id);
      setMode(null);
      setFile(null);
      setNotice(
        "Text extracted. Review it below, then choose Use in company memory. It is not used in answers yet.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed. Try again.");
    } finally {
      try {
        await onRefresh();
      } catch {
        setError(
          (current) =>
            current || "Could not reload the library. Use Refresh library.",
        );
      }
      setBusy(false);
    }
  }
  const filtered = sources.filter((source) =>
    `${source.title} ${source.locator}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <section className="mt-7" aria-label="Documents and websites">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Documents &amp; websites</h2>
          <p className="mt-1 text-xs text-black/55">
            {
              sources.filter(
                (source) => source.enabled && source.status === "ready",
              ).length
            }{" "}
            active · {sources.length}/25 sources · Shared within this company
            only
          </p>
        </div>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={async () => {
            setError("");
            try {
              await onRefresh();
              setSelected(null);
            } catch {
              setError("Could not refresh the library.");
            }
          }}
        >
          Refresh library
        </button>
      </div>
      {!readOnly && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            disabled={busy}
            className={`rounded-2xl border p-5 text-left transition hover:border-black/30 ${mode === "file" ? "border-[#64765a] bg-[#e8ece3]" : "border-black/10 bg-white"}`}
            onClick={() => {
              setMode("file");
              if (mode !== "file") setFile(null);
              setError("");
              setNotice("");
            }}
          >
            <span className="text-xl" aria-hidden="true">
              ↥
            </span>
            <span className="mt-3 block font-medium">Upload a document</span>
            <span className="mt-1 block text-xs leading-5 text-black/55">
              PDF, Word (.docx), TXT, Markdown (.md / .markdown)
              <br />5 MB per file · Text extraction, no OCR
            </span>
          </button>
          <button
            disabled={busy}
            className={`rounded-2xl border p-5 text-left transition hover:border-black/30 ${mode === "website" ? "border-[#64765a] bg-[#e8ece3]" : "border-black/10 bg-white"}`}
            onClick={() => {
              setMode("website");
              setError("");
              setNotice("");
            }}
          >
            <span className="text-xl" aria-hidden="true">
              ◎
            </span>
            <span className="mt-3 block font-medium">Import a website</span>
            <span className="mt-1 block text-xs leading-5 text-black/55">
              One public page or a crawl of up to 5 pages
              <br />
              No sign-in, scripts, or private networks
            </span>
          </button>
        </div>
      )}
      {mode && !readOnly && (
        <form
          key={mode}
          onSubmit={submit}
          className="mt-4 space-y-4 rounded-2xl border border-black/10 bg-white p-5"
        >
          {mode === "file" ? (
            <label className="field-label">
              Choose document
              <input
                className="field mt-2 file:mr-4 file:rounded-lg file:border-0 file:bg-[#e8ece3] file:px-3 file:py-2"
                type="file"
                accept={DOCUMENT_ACCEPT}
                aria-describedby="document-upload-help"
                required
                disabled={busy}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <span
                id="document-upload-help"
                className="mt-2 block text-xs leading-5 font-normal text-black/55"
              >
                Markdown files (.md, .MD and .markdown) are supported. Save text
                files as UTF-8. File contents are imported as text, not run as
                code.
              </span>
            </label>
          ) : (
            <>
              <label className="field-label">
                Website URL
                <input
                  className="field mt-2"
                  placeholder="www.your-company.com/about"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby="website-url-help"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  maxLength={2000}
                  required
                  disabled={busy}
                />
              </label>
              <p
                id="website-url-help"
                className="text-xs leading-5 text-black/55"
              >
                Enter a domain or a full website address. We add https:// when
                it is missing; an existing http:// or https:// is preserved.
              </p>
              <label className="flex items-start gap-2 text-sm">
                <input
                  className="mt-1"
                  type="checkbox"
                  checked={crawl}
                  onChange={(e) => setCrawl(e.target.checked)}
                  disabled={busy}
                />
                <span>
                  Also import up to four eligible links from this page.
                  <span className="block text-xs leading-5 text-black/55">
                    Same site only; not a full-site crawl. Robots restrictions
                    and safety limits may reduce the result.
                  </span>
                </span>
              </label>
            </>
          )}
          <label className="flex items-start gap-2 text-xs leading-5 text-black/65">
            <input type="checkbox" required disabled={busy} className="mt-1" />
            <span>
              I’m authorized to import this content and share its extracted text
              with this company’s employees. When used in chat, selected
              excerpts may be sent to OpenAI.
            </span>
          </label>
          <p className="text-xs leading-5 text-black/50">
            Extraction runs locally without paid model calls. Original uploads
            are discarded after extraction. Only text and source details are
            saved. Avoid sensitive information in this prototype.
          </p>
          <div className="flex gap-3">
            <button disabled={busy} className="primary-button">
              {busy
                ? mode === "file"
                  ? "Extracting document…"
                  : "Reading website…"
                : "Extract & review"}
            </button>
            <button
              type="button"
              disabled={busy}
              className="secondary-button"
              onClick={() => {
                setMode(null);
                setFile(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-xl bg-[#e8ece3] p-4 text-sm">
          {notice}
        </p>
      )}
      {busy && (
        <p role="status" className="mt-4 text-xs leading-5 text-black/60">
          Importing one source. You can review it before it becomes available to
          Avatar.
        </p>
      )}
      {!!sources.length && (
        <input
          aria-label="Search sources"
          className="field mt-5 bg-white"
          placeholder="Search documents and websites…"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <div className="mt-4 space-y-3">
        {filtered.map((source) => (
          <button
            key={source.id}
            disabled={busy}
            className={`flex w-full flex-wrap items-start justify-between gap-3 rounded-xl border bg-white p-4 text-left ${selected === source.id ? "border-[#64765a]" : "border-black/10"}`}
            onClick={() => setSelected(source.id)}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">
                {source.title}
              </span>
              <span className="mt-1 block text-xs leading-5 break-words text-black/55">
                {source.kind === "file" ? "Document" : "Website"} ·{" "}
                {source.characters.toLocaleString()} characters ·{" "}
                {source.chunks} excerpts
                <br />
                {source.error ??
                  `Updated ${new Date(source.updatedAt).toLocaleString()}`}
              </span>
            </span>
            <span
              className={`rounded-full px-3 py-1 text-[11px] ${source.enabled ? "bg-[#e8ece3]" : "bg-[#f4f4f0]"}`}
            >
              {source.status === "ready"
                ? "Used in answers"
                : source.status === "review"
                  ? "Review / paused"
                  : source.status === "failed"
                    ? "Import failed"
                    : "Importing…"}
            </span>
          </button>
        ))}
      </div>
      {!sources.length && !busy && (
        <p className="mt-4 rounded-xl border border-dashed border-black/20 p-6 text-sm leading-6 text-black/55">
          Start with your company handbook, a policy document, or your website.
          Avatar will extract the text and show you what it learned before using
          it.
        </p>
      )}
      {selected && (
        <SourcePreview
          key={
            selected + (sources.find((s) => s.id === selected)?.updatedAt ?? "")
          }
          id={selected}
          onRefresh={onRefresh}
          onClose={() => setSelected(null)}
          readOnly={readOnly}
        />
      )}
    </section>
  );
}
