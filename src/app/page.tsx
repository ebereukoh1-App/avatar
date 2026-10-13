"use client";

import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

const navigation = [
  { label: "Home", symbol: "\u2302", active: true },
  { label: "Company memory", symbol: "\u25c7" },
  { label: "Workflows", symbol: "\u21c4" },
  { label: "Connections", symbol: "\u2295" },
  { label: "Activity", symbol: "\u25f4" },
];

const suggestions = [
  {
    title: "Catch me up",
    description: "Summarize what changed across the company today.",
    prompt:
      "Help me create a concise daily company update. Ask me for the information you need.",
  },
  {
    title: "Find company knowledge",
    description: "Ask across policies, conversations, files, and tools.",
    prompt:
      "I need to find something in our company knowledge. Ask me what I am looking for.",
  },
  {
    title: "Run a workflow",
    description: "Coordinate a task across connected business systems.",
    prompt:
      "Help me design a company workflow. Ask me about the outcome and systems involved.",
  },
];

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
};

function createMessageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function readError(response: Response) {
  try {
    const payload = (await response.json()) as { error?: unknown };

    if (typeof payload.error === "string") {
      return payload.error;
    }
  } catch {
    // The fallback below covers non-JSON server errors.
  }

  return "Avatar could not complete that request.";
}

export default function HomePage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const conversationEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    conversationEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage(messageText: string) {
    const content = messageText.trim();

    if (!content || isSending) {
      return;
    }

    const userMessage: ChatMessage = {
      id: createMessageId(),
      role: "user",
      content,
    };
    const assistantMessageId = createMessageId();
    const conversation = [...messages, userMessage];

    setMessages([
      ...conversation,
      {
        id: assistantMessageId,
        role: "assistant",
        content: "",
        pending: true,
      },
    ]);
    setInput("");
    setError(null);
    setIsSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: conversation.map(({ role, content: messageContent }) => ({
            role,
            content: messageContent,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error(await readError(response));
      }

      if (!response.body) {
        throw new Error("Avatar returned an empty response.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantText = "";

      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          assistantText += decoder.decode();
          break;
        }

        assistantText += decoder.decode(value, { stream: true });
        const streamedText = assistantText;

        setMessages((currentMessages) =>
          currentMessages.map((message) =>
            message.id === assistantMessageId
              ? { ...message, content: streamedText }
              : message,
          ),
        );
      }

      if (!assistantText.trim()) {
        throw new Error("Avatar returned an empty response.");
      }

      setMessages((currentMessages) =>
        currentMessages.map((message) =>
          message.id === assistantMessageId
            ? { ...message, content: assistantText, pending: false }
            : message,
        ),
      );
    } catch (requestError) {
      setMessages((currentMessages) =>
        currentMessages.filter((message) => message.id !== assistantMessageId),
      );
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Avatar could not complete that request.",
      );
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  function chooseSuggestion(prompt: string) {
    setInput(prompt);
    setError(null);
    textareaRef.current?.focus();
  }

  return (
    <main className="min-h-screen bg-[#f4f4f0] text-[#171714]">
      <div className="mx-auto flex h-screen max-w-[1600px] overflow-hidden">
        <aside className="hidden w-72 shrink-0 border-r border-black/8 bg-[#edede7] p-5 lg:flex lg:flex-col">
          <div className="flex items-center gap-3 px-2">
            <div className="grid size-9 place-items-center rounded-xl bg-[#171714] text-sm font-semibold text-white">
              A
            </div>
            <div>
              <p className="font-semibold tracking-tight">Avatar</p>
              <p className="text-xs text-black/45">Company intelligence</p>
            </div>
          </div>

          <button
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-[#171714] px-4 py-3 text-sm font-medium text-white transition hover:bg-black"
            onClick={() => {
              setMessages([]);
              setInput("");
              setError(null);
            }}
            type="button"
          >
            <span aria-hidden="true">+</span>
            New conversation
          </button>

          <nav aria-label="Primary" className="mt-7 space-y-1">
            {navigation.map((item) => (
              <button
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                  item.active
                    ? "bg-white font-medium shadow-sm"
                    : "text-black/58 hover:bg-white/60 hover:text-black"
                }`}
                key={item.label}
                type="button"
              >
                <span aria-hidden="true" className="w-5 text-center text-base">
                  {item.symbol}
                </span>
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-xl border border-black/8 bg-white/65 p-4">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-emerald-500" />
              <p className="text-xs font-medium">Chat foundation ready</p>
            </div>
            <p className="mt-2 text-xs leading-5 text-black/48">
              Company memory, connectors, and actions are not connected yet.
            </p>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center justify-between border-b border-black/8 bg-white/55 px-5 backdrop-blur md:px-8">
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-[#171714] text-xs font-semibold text-white lg:hidden">
                A
              </div>
              <div>
                <p className="text-sm font-medium">Company workspace</p>
                <p className="text-xs text-black/42">Internal</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs text-black/55 sm:inline-flex">
                0 tools connected
              </span>
              <div className="grid size-8 place-items-center rounded-full bg-[#dbd9cf] text-xs font-semibold">
                EU
              </div>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col px-5 md:px-10">
            <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto py-8 md:py-12">
                {messages.length === 0 ? (
                  <div className="flex min-h-full flex-col justify-center">
                    <div className="mb-9 text-center">
                      <div className="mx-auto mb-5 grid size-12 place-items-center rounded-2xl bg-[#171714] text-lg font-semibold text-white shadow-lg shadow-black/10">
                        A
                      </div>
                      <h1 className="text-3xl font-semibold tracking-[-0.04em] md:text-4xl">
                        What should Avatar handle?
                      </h1>
                      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-black/52 md:text-base">
                        One shared company assistant for knowledge,
                        coordination, and action across every connected tool.
                      </p>
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      {suggestions.map((suggestion) => (
                        <button
                          className="rounded-2xl border border-black/8 bg-white/75 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-black/16 hover:bg-white hover:shadow-md"
                          key={suggestion.title}
                          onClick={() => chooseSuggestion(suggestion.prompt)}
                          type="button"
                        >
                          <span className="text-sm font-medium">
                            {suggestion.title}
                          </span>
                          <span className="mt-1.5 block text-xs leading-5 text-black/48">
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
                        className={`flex gap-3 ${
                          message.role === "user"
                            ? "justify-end"
                            : "justify-start"
                        }`}
                        key={message.id}
                      >
                        {message.role === "assistant" && (
                          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#171714] text-xs font-semibold text-white">
                            A
                          </div>
                        )}
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 whitespace-pre-wrap md:max-w-[75%] ${
                            message.role === "user"
                              ? "bg-[#171714] text-white"
                              : "border border-black/8 bg-white text-black/78 shadow-sm"
                          }`}
                        >
                          {message.content || (
                            <span
                              aria-label="Avatar is responding"
                              className="inline-flex gap-1"
                            >
                              <span className="size-1.5 animate-pulse rounded-full bg-black/35" />
                              <span className="size-1.5 animate-pulse rounded-full bg-black/35 [animation-delay:150ms]" />
                              <span className="size-1.5 animate-pulse rounded-full bg-black/35 [animation-delay:300ms]" />
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    <div ref={conversationEndRef} />
                  </div>
                )}
              </div>

              <div className="shrink-0 bg-[#f4f4f0] pt-3 pb-5 md:pb-7">
                {error && (
                  <div
                    className="mb-3 rounded-xl border border-amber-700/15 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
                    role="alert"
                  >
                    {error}
                  </div>
                )}

                <form
                  className="rounded-2xl border border-black/10 bg-white p-3 shadow-[0_12px_40px_rgba(0,0,0,0.06)]"
                  onSubmit={handleSubmit}
                >
                  <label className="sr-only" htmlFor="message">
                    Message Avatar
                  </label>
                  <textarea
                    className="min-h-20 w-full resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-black/34 disabled:cursor-not-allowed"
                    disabled={isSending}
                    id="message"
                    maxLength={8_000}
                    name="message"
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask Avatar anything about your company..."
                    ref={textareaRef}
                    rows={3}
                    value={input}
                  />
                  <div className="flex items-center justify-between border-t border-black/6 pt-3">
                    <button
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-black/52 transition hover:bg-black/5 hover:text-black"
                      type="button"
                    >
                      + Add context
                    </button>
                    <button
                      aria-label="Send message"
                      className="grid size-8 place-items-center rounded-lg bg-[#171714] text-sm text-white transition hover:bg-black disabled:cursor-not-allowed disabled:bg-black/25"
                      disabled={!input.trim() || isSending}
                      type="submit"
                    >
                      <span aria-hidden="true">{isSending ? "…" : "↑"}</span>
                    </button>
                  </div>
                </form>
                <p className="mt-3 text-center text-[11px] text-black/38">
                  Avatar will ask for approval before taking sensitive actions.
                  Press Enter to send and Shift+Enter for a new line.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
