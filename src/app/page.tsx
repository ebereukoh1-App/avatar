"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { CompanyForm } from "@/components/company-form";
import { MemoryPanel } from "@/components/memory-panel";
import { AccountGate, SignOut, goToCompanies } from "@/components/account-gate";
import { GmailPanel } from "@/components/gmail-panel";
import { TeamPanel } from "@/components/team-panel";
import { AuditPanel } from "@/components/audit-panel";
import { canManageTeam } from "@/lib/tenancy/roles";
import type { CompanyWorkspace, Membership, Viewer } from "@/lib/tenancy/types";
import {
  requestJson,
  responseError,
  workspaceHeaders,
} from "@/lib/workspace/client";
import type {
  ChatEvent,
  CompanyProfile,
  Conversation,
  SavedMessage,
} from "@/lib/workspace/types";

type View =
  "chat" | "memory" | "company" | "gmail" | "approvals" | "team" | "audit";
type DisplayMessage = SavedMessage & { pending?: boolean };

function selectConversationUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("chat", id);
  else url.searchParams.delete("chat");
  window.history.replaceState(null, "", url);
}

export default function HomePage() {
  return (
    <AccountGate>
      {(viewer, company) => (
        <AvatarWorkspace viewer={viewer} company={company} />
      )}
    </AccountGate>
  );
}

function AvatarWorkspace({
  viewer,
  company,
}: {
  viewer: Viewer;
  company: Membership;
}) {
  const [workspace, setWorkspace] = useState<CompanyWorkspace | null>(null);
  const [selectedView, setView] = useState<View>("chat");
  const role = workspace?.role ?? company.role;
  const managesTeam = canManageTeam(role);
  const canUseGmail = role !== "viewer";
  const view =
    (!managesTeam &&
      (selectedView === "team" ||
        selectedView === "company" ||
        selectedView === "audit")) ||
    (!canUseGmail && (selectedView === "gmail" || selectedView === "approvals"))
      ? "chat"
      : selectedView;
  const [useGmail, setUseGmail] = useState(false);
  const [memorySource, setMemorySource] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const busy = loading || sending;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await requestJson<CompanyWorkspace>("/api/workspace");
        if (!active) return;
        setWorkspace(data);
        if (new URL(window.location.href).searchParams.get("view") === "gmail")
          setView("gmail");
        const id = new URL(window.location.href).searchParams.get("chat");
        if (
          id &&
          data.conversations.some((conversation) => conversation.id === id)
        ) {
          const conversation = await requestJson<Conversation>(
            `/api/conversations/${id}`,
          );
          if (active) {
            setConversationId(id);
            setMessages(conversation.messages);
          }
        } else if (id) selectConversationUrl(null);
      } catch (error) {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : "Could not load workspace.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const syncPermissions = () => {
      if (document.visibilityState !== "visible") return;
      requestJson<CompanyWorkspace>("/api/workspace")
        .then((data) => {
          if (active) setWorkspace(data);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    };
    window.addEventListener("focus", syncPermissions);
    document.addEventListener("visibilitychange", syncPermissions);
    return () => {
      active = false;
      window.removeEventListener("focus", syncPermissions);
      document.removeEventListener("visibilitychange", syncPermissions);
    };
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function refresh() {
    setWorkspace(await requestJson<CompanyWorkspace>("/api/workspace"));
  }

  async function openConversation(id: string) {
    if (busy) return;
    setLoading(true);
    setError("");
    try {
      const conversation = await requestJson<Conversation>(
        `/api/conversations/${id}`,
      );
      setConversationId(id);
      setMessages(conversation.messages);
      setInput("");
      setView("chat");
      setHistoryOpen(false);
      selectConversationUrl(id);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not open conversation.",
      );
    } finally {
      setLoading(false);
    }
  }

  function newConversation() {
    if (busy) return;
    setMessages([]);
    setConversationId(null);
    setInput("");
    setError("");
    setUseGmail(false);
    setView("chat");
    setHistoryOpen(false);
    selectConversationUrl(null);
  }

  async function saveCompany(profile: CompanyProfile) {
    const data = await requestJson<CompanyWorkspace>(
      "/api/workspace",
      "PUT",
      profile,
    );
    const firstSetup = !workspace?.profile;
    setWorkspace(data);
    if (firstSetup) setView("chat");
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const content = input.trim();
    if (!content || busy || !workspace?.profile) return;
    setSending(true);
    setError("");
    abort.current = new AbortController();
    const pendingId = crypto.randomUUID();
    let completed = false;
    let started = false;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: workspaceHeaders(),
        body: JSON.stringify({
          conversationId,
          message: content,
          useGmail: useGmail && canUseGmail,
        }),
        signal: abort.current.signal,
      });
      if (!response.ok) throw new Error(await responseError(response));
      if (!response.body) throw new Error("Avatar returned an empty reply.");
      function processLine(line: string) {
        if (!line.trim()) return;
        const event = JSON.parse(line) as ChatEvent;
        if (event.type === "started") {
          started = true;
          setConversationId(event.conversationId);
          selectConversationUrl(event.conversationId);
          setInput("");
          setMessages((current) => [
            ...current,
            event.userMessage,
            {
              id: pendingId,
              role: "assistant",
              content: "",
              sources: event.sources,
              pending: true,
            },
          ]);
        } else if (event.type === "delta") {
          setMessages((current) =>
            current.map((message) =>
              message.id === pendingId
                ? { ...message, content: message.content + event.text }
                : message,
            ),
          );
        } else if (event.type === "completed") {
          completed = true;
          setMessages((current) =>
            current.map((message) =>
              message.id === pendingId ? event.message : message,
            ),
          );
        } else if (event.type === "error") throw new Error(event.message);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          buffer += done
            ? decoder.decode()
            : decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) processLine(line);
          if (done) {
            if (buffer) processLine(buffer);
            break;
          }
        }
      } finally {
        reader.releaseLock();
      }
      if (!completed)
        throw new Error(
          "The reply was interrupted. Your question is saved; please try again.",
        );
    } catch (error) {
      setMessages((current) =>
        current.filter((message) => message.id !== pendingId),
      );
      setError(
        abort.current?.signal.aborted
          ? "Reply stopped. Your question is saved if it reached Avatar."
          : error instanceof Error
            ? error.message
            : "Could not send message.",
      );
      if (started) setInput(content);
    } finally {
      abort.current = null;
      try {
        await refresh();
      } catch {
        setError(
          (current) =>
            current ||
            "Could not refresh conversation history. Reload to try again.",
        );
      }
      setSending(false);
      textarea.current?.focus();
    }
  }

  function keyboard(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void send();
    }
  }

  const navigation: { id: View; label: string; symbol: string }[] = [
    { id: "chat", label: "Chat", symbol: "⌂" },
    { id: "memory", label: "Company memory", symbol: "◇" },
    ...(canUseGmail
      ? [
          { id: "gmail" as const, label: "My Gmail", symbol: "✉" },
          { id: "approvals" as const, label: "My approvals", symbol: "✓" },
        ]
      : []),
    ...(managesTeam
      ? [
          { id: "team" as const, label: "Team", symbol: "♧" },
          { id: "company" as const, label: "Company details", symbol: "◎" },
          { id: "audit" as const, label: "Audit history", symbol: "◷" },
        ]
      : []),
  ];
  const history = (
    <div className="space-y-1">
      {workspace?.conversations.map((conversation) => (
        <button
          key={conversation.id}
          type="button"
          disabled={busy}
          onClick={() => void openConversation(conversation.id)}
          className={`block w-full truncate rounded-lg px-3 py-2 text-left text-xs hover:bg-white/70 ${conversationId === conversation.id ? "bg-white font-medium" : "text-black/65"}`}
          title={conversation.title}
        >
          {conversation.title}
        </button>
      ))}
      {!workspace?.conversations.length && (
        <p className="px-3 text-xs leading-5 text-black/50">
          Your conversations will appear here.
        </p>
      )}
    </div>
  );

  return (
    <main className="h-dvh min-h-[480px] bg-[#f4f4f0] text-[#171714]">
      <div className="mx-auto flex h-full max-w-[1600px] overflow-hidden">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-black/8 bg-[#edede7] p-5 lg:flex">
          <div className="flex items-center gap-3 px-2">
            <div className="avatar-mark">A</div>
            <div>
              <p className="font-semibold tracking-tight">Avatar</p>
              <p className="text-xs text-black/55">Company intelligence</p>
            </div>
          </div>
          <button
            type="button"
            className="primary-button mt-7 w-full"
            onClick={newConversation}
            disabled={busy || !workspace?.profile}
          >
            + New conversation
          </button>
          <nav aria-label="Primary" className="mt-6 space-y-1">
            {navigation.map((item) => (
              <button
                key={item.id}
                disabled={busy || !workspace?.profile}
                aria-current={view === item.id ? "page" : undefined}
                onClick={() => {
                  setView(item.id);
                  setError("");
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${view === item.id ? "bg-white font-medium shadow-sm" : "text-black/65 hover:bg-white/50"}`}
              >
                <span aria-hidden="true">{item.symbol}</span>
                {item.label}
              </button>
            ))}
          </nav>
          <div className="mt-6 flex items-center justify-between px-3">
            <p className="eyebrow">Your private chats</p>
            <span className="text-xs text-black/50">
              {workspace?.conversations.length ?? 0}
            </span>
          </div>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto">{history}</div>
          <div className="mt-5 rounded-xl border border-black/8 bg-white/65 p-3">
            <p className="text-xs font-medium">
              Local prototype · Internal only
            </p>
            <p className="mt-1 text-[11px] leading-5 text-black/60">
              Company memory is shared. Your chats, mailbox, and approvals are
              private to you in this company.
            </p>
          </div>
        </aside>
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-black/8 bg-white/55 px-4 md:px-8">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {workspace?.profile?.name ?? "Avatar workspace"}
              </p>
              <p className="text-[11px] text-black/55">
                {viewer.name} · {role} · Local development
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden rounded-full border border-black/10 px-3 py-1.5 text-xs text-black/60 sm:block">
                {workspace?.notes.length ?? 0} shared memory notes
              </span>
              <button onClick={goToCompanies} className="text-xs underline">
                Companies
              </button>
              <SignOut />
              <button
                type="button"
                className="secondary-button lg:hidden"
                disabled={busy || !workspace?.profile}
                onClick={newConversation}
              >
                + New
              </button>
            </div>
          </header>
          <nav
            aria-label="Mobile navigation"
            className="flex shrink-0 flex-wrap gap-1 border-b border-black/8 px-2 py-2 lg:hidden"
          >
            {navigation.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busy || !workspace?.profile}
                onClick={() => {
                  setView(item.id);
                  setHistoryOpen(false);
                }}
                className={`rounded-lg px-2.5 py-2 text-xs ${view === item.id ? "bg-white font-medium" : "text-black/60"}`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="rounded-lg px-2.5 py-2 text-xs"
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen(!historyOpen)}
              disabled={busy}
            >
              History
            </button>
          </nav>
          {historyOpen && (
            <div className="max-h-52 shrink-0 overflow-y-auto border-b border-black/10 bg-[#edede7] p-3 lg:hidden">
              {history}
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="mx-4 mt-3 rounded-xl border border-amber-700/15 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
            >
              {error}
              {!workspace && (
                <button
                  onClick={() => window.location.reload()}
                  className="ml-2 font-semibold underline"
                >
                  Reload workspace
                </button>
              )}
            </div>
          )}
          {loading && !workspace ? (
            <div
              role="status"
              className="grid flex-1 place-items-center text-sm text-black/60"
            >
              Opening your workspace…
            </div>
          ) : !workspace ? (
            <div className="p-8 text-sm text-black/60">
              Your workspace is unavailable. Check that Avatar is running
              locally.
            </div>
          ) : view === "gmail" || view === "approvals" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 md:px-10">
              <GmailPanel key={view} approvals={view === "approvals"} />
            </div>
          ) : view === "audit" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 md:px-10">
              <AuditPanel
                key={`${company.companyId}:${role}`}
                timezone={workspace.profile.timezone}
              />
            </div>
          ) : view === "team" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 md:px-10">
              <TeamPanel
                key={role}
                actorRole={role}
                actorId={viewer.id}
                onRefresh={refresh}
              />
            </div>
          ) : !workspace.profile || view === "company" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 md:px-10">
              <CompanyForm
                key={workspace.profile ? "existing" : "new"}
                profile={workspace.profile}
                onSave={saveCompany}
              />
            </div>
          ) : view === "memory" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 md:px-10">
              <MemoryPanel
                notes={workspace.notes}
                sources={workspace.sources}
                onRefresh={refresh}
                focusSource={memorySource}
                readOnly={workspace.role === "viewer"}
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col px-4 md:px-10">
              <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
                <div
                  className="min-h-0 flex-1 overflow-y-auto py-7 md:py-10"
                  aria-busy={sending || loading}
                >
                  {messages.length === 0 ? (
                    <div className="flex min-h-full flex-col justify-center">
                      <div className="mb-8 text-center">
                        <div className="avatar-mark mx-auto mb-5 size-12 text-lg shadow-lg shadow-black/10">
                          A
                        </div>
                        <p className="eyebrow">Your company, in context</p>
                        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.04em] md:text-4xl">
                          What should Avatar handle?
                        </h1>
                        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-black/60">
                          A place to think, find company knowledge, and prepare
                          the next step. Start with a conversation.
                        </p>
                      </div>
                      {!workspace.notes.length &&
                        !workspace.sources.some((source) => source.enabled) && (
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-[#e8ece3] p-4">
                            <p className="max-w-sm text-xs leading-5">
                              Give Avatar its first source—a company document,
                              website, or useful note.
                            </p>
                            <button
                              type="button"
                              className="text-xs font-semibold underline"
                              onClick={() => setView("memory")}
                            >
                              Add company memory →
                            </button>
                          </div>
                        )}
                      <div className="grid gap-3 sm:grid-cols-3">
                        {[
                          {
                            title: "Find company knowledge",
                            description:
                              "Ask a question using your saved notes.",
                            prompt:
                              "Help me find a company policy. Ask me what I am looking for.",
                          },
                          {
                            title: "Think through a task",
                            description: "Turn an idea into a practical plan.",
                            prompt:
                              "Help me plan a task for our company. Ask me about the outcome first.",
                          },
                          {
                            title: "Draft an update",
                            description: "Prepare a message for your team.",
                            prompt:
                              "Help me draft a team update. Ask me what has changed and who it is for.",
                          },
                        ].map((suggestion) => (
                          <button
                            key={suggestion.title}
                            type="button"
                            className="rounded-2xl border border-black/8 bg-white/75 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:bg-white"
                            onClick={() => {
                              setInput(suggestion.prompt);
                              textarea.current?.focus();
                            }}
                          >
                            <span className="text-sm font-medium">
                              {suggestion.title}
                            </span>
                            <span className="mt-2 block text-xs leading-5 text-black/55">
                              {suggestion.description}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {messages.map((message) => (
                        <div
                          key={message.id}
                          className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}
                        >
                          {message.role === "assistant" && (
                            <div
                              className="avatar-mark size-8 shrink-0 rounded-lg text-xs"
                              aria-hidden="true"
                            >
                              A
                            </div>
                          )}
                          <div
                            className={`max-w-[85%] min-w-0 rounded-2xl px-4 py-3 text-sm leading-6 md:max-w-[80%] ${message.role === "user" ? "bg-[#171714] text-white" : "border border-black/8 bg-white text-black/80 shadow-sm"}`}
                          >
                            <p className="break-words whitespace-pre-wrap">
                              {message.content || (
                                <span
                                  role="status"
                                  className="animate-pulse text-black/55"
                                >
                                  Reading and thinking…
                                </span>
                              )}
                            </p>
                            {message.sources.length > 0 && (
                              <div className="mt-3 border-t border-black/10 pt-2">
                                <p className="text-[10px] font-medium tracking-wide text-black/50 uppercase">
                                  Sources supplied for this reply
                                </p>
                                <ol className="mt-1 space-y-1 text-xs text-black/60">
                                  {message.sources.map((source, index) => (
                                    <li key={source.id}>
                                      {source.sourceId ? (
                                        <button
                                          type="button"
                                          className="text-left underline"
                                          onClick={() => {
                                            setMemorySource(source.sourceId!);
                                            setView("memory");
                                          }}
                                        >
                                          [{index + 1}] {source.title} →
                                        </button>
                                      ) : (
                                        <>
                                          [{index + 1}] {source.title}
                                        </>
                                      )}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                      <div ref={bottom} />
                    </div>
                  )}
                </div>
                <div className="shrink-0 pt-3 pb-4 md:pb-6">
                  <form
                    onSubmit={(event) => void send(event)}
                    className="rounded-2xl border border-black/10 bg-white p-3 shadow-[0_12px_40px_rgba(0,0,0,0.06)]"
                  >
                    <label className="sr-only" htmlFor="message">
                      Message Avatar
                    </label>
                    <textarea
                      id="message"
                      className="min-h-20 w-full resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-black/45"
                      ref={textarea}
                      value={input}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={keyboard}
                      disabled={busy}
                      maxLength={8000}
                      rows={3}
                      placeholder="Ask Avatar about your company…"
                    />
                    <div className="flex items-center justify-between border-t border-black/6 pt-3">
                      {canUseGmail && (
                        <label className="flex items-center gap-2 text-xs text-black/60">
                          <input
                            type="checkbox"
                            checked={useGmail}
                            onChange={(e) => setUseGmail(e.target.checked)}
                            disabled={busy}
                          />
                          Use my Gmail
                        </label>
                      )}
                      <button
                        type="button"
                        className="rounded-lg px-2 py-1.5 text-xs text-black/60 hover:bg-black/5"
                        onClick={() => setView("memory")}
                        disabled={busy}
                      >
                        ◇ Company memory
                      </button>
                      {sending ? (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => abort.current?.abort()}
                        >
                          Stop reply
                        </button>
                      ) : (
                        <button
                          type="submit"
                          aria-label="Send message"
                          className="grid size-9 place-items-center rounded-lg bg-[#171714] text-white disabled:bg-black/25"
                          disabled={!input.trim() || busy}
                        >
                          ↑
                        </button>
                      )}
                    </div>
                  </form>
                  <p className="mt-3 text-center text-[11px] leading-4 text-black/50">
                    {useGmail && canUseGmail
                      ? "Gmail search results and email content may be sent to OpenAI and saved in your private chat. Sending always requires approval in My approvals."
                      : "Private chat · Shared company memory · Gmail access is off for this message. Earlier email content in this conversation may still be in context."}{" "}
                    Verify important answers.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
