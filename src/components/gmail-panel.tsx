"use client";

import { useEffect, useState, type FormEvent } from "react";
import { requestJson } from "@/lib/workspace/client";
import type { EmailAction, GmailConnection } from "@/lib/tenancy/types";
import type { GmailMessage } from "@/lib/connectors/gmail";

type Status = { configured: boolean; connection: GmailConnection | null };

export function GmailPanel({ approvals = false }: { approvals?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [actions, setActions] = useState<EmailAction[]>([]);
  const [messages, setMessages] = useState<GmailMessage[]>([]);
  const [message, setMessage] = useState<GmailMessage | null>(null);
  const [query, setQuery] = useState("in:inbox");
  const [review, setReview] = useState<EmailAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());

  async function refresh() {
    const [connection, pending] = await Promise.all([
      requestJson<Status>("/api/connectors/gmail"),
      requestJson<EmailAction[]>("/api/actions"),
    ]);
    setStatus(connection);
    setActions(pending);
    setNow(Date.now());
  }
  useEffect(() => {
    let active = true;
    Promise.all([
      requestJson<Status>("/api/connectors/gmail"),
      requestJson<EmailAction[]>("/api/actions"),
    ])
      .then(([connection, pending]) => {
        if (active) {
          setStatus(connection);
          setActions(pending);
          setNow(Date.now());
          const url = new URL(window.location.href);
          const result = url.searchParams.get("gmail");
          if (result === "denied" || result === "failed")
            setNotice(
              "Gmail was not connected. Check Google permissions, test-user access, and the redirect URI, then try again.",
            );
          if (result) {
            url.searchParams.delete("gmail");
            window.history.replaceState(null, "", url);
          }
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gmail request failed.");
    } finally {
      setBusy(false);
    }
  }
  async function compose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await run(async () => {
      const action = await requestJson<EmailAction>("/api/actions", "POST", {
        to: data.get("to"),
        subject: data.get("subject"),
        body: data.get("body"),
      });
      setReview(action);
      form.reset();
      await refresh();
      setNotice("Email prepared, not sent. Review the exact contents below.");
    });
  }

  return (
    <div className="mx-auto max-w-3xl py-8 md:py-12">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow">
            {approvals ? "You stay in control" : "Your private connection"}
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            {approvals ? "Review before action." : "Gmail, with boundaries."}
          </h1>
        </div>
        <button
          disabled={busy}
          className="secondary-button"
          onClick={() => void run(refresh)}
        >
          Refresh
        </button>
      </div>
      <p className="mt-3 text-sm leading-6 text-black/60">
        {approvals
          ? "Only you can approve emails from your connected mailbox. Every approval is for one exact recipient, subject, and message. Nothing sends automatically."
          : "Read email and prepare your next step. Your mailbox is not shared with other employees, and incoming emails cannot approve actions."}
      </p>
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"
        >
          {error} If a send was interrupted, refresh its status before preparing
          another email.
        </p>
      )}
      {notice && (
        <p role="status" className="mt-5 rounded-xl bg-[#e8ece3] p-4 text-sm">
          {notice}
        </p>
      )}
      {!status && !error && (
        <p role="status" className="mt-5 text-sm">
          Loading your connection…
        </p>
      )}
      {!approvals && status && (
        <>
          <section className="mt-7 rounded-2xl border border-black/10 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-medium">
                  {status.connection
                    ? status.connection.email
                    : "Connect your Gmail"}
                </h2>
                <p className="mt-1 text-xs text-black/55">
                  {status.connection
                    ? "Connected to this employee in this company only"
                    : "Google permission: read mail and send approved mail"}
                </p>
              </div>
              {status.connection ? (
                <button
                  disabled={busy}
                  className="secondary-button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Disconnect Gmail and reject pending emails? Emails already being sent cannot be recalled. You can also revoke Avatar in your Google Account settings.",
                      )
                    )
                      void run(async () => {
                        await requestJson("/api/connectors/gmail", "DELETE");
                        setMessages([]);
                        setMessage(null);
                        setReview(null);
                        await refresh();
                      });
                  }}
                >
                  Disconnect
                </button>
              ) : (
                <button
                  className="primary-button"
                  disabled={busy || !status.configured}
                  onClick={() =>
                    void run(async () => {
                      const result = await requestJson<{ url: string }>(
                        "/api/connectors/gmail/start",
                        "POST",
                        {},
                      );
                      window.location.assign(result.url);
                    })
                  }
                >
                  Continue with Google
                </button>
              )}
            </div>
            {!status.configured && (
              <div className="mt-4 rounded-xl bg-[#f4f4f0] p-4 text-sm leading-6">
                <p className="font-medium">Google setup needed once</p>
                <p>
                  Create an Avatar Google OAuth client, enable the Gmail API,
                  and add its client ID and secret to this app’s local
                  environment. Follow{" "}
                  <code className="text-xs">docs/GMAIL-SETUP.md</code> in the
                  project. Restart Avatar after saving. Never paste secrets into
                  chat.
                </p>
              </div>
            )}
            <p className="mt-4 text-xs leading-5 text-black/55">
              Connecting Gmail does not give the AI access automatically. Switch
              on “Use my Gmail” in chat when you want email content sent to the
              model. Manual inbox browsing below does not call OpenAI. Gmail
              credentials are encrypted on this Mac.
            </p>
          </section>
          {status.connection && (
            <>
              <section className="mt-7 rounded-2xl border border-black/10 bg-white p-5">
                <h2 className="font-medium">Read your mailbox</h2>
                <form
                  className="mt-4 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(async () => {
                      setMessage(null);
                      setMessages(
                        await requestJson<GmailMessage[]>(
                          `/api/connectors/gmail/messages?q=${encodeURIComponent(query)}`,
                        ),
                      );
                      setNotice(
                        "Search complete. Up to five matching emails are shown.",
                      );
                    });
                  }}
                >
                  <input
                    aria-label="Search Gmail"
                    className="field min-w-0"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    maxLength={300}
                    required
                    disabled={busy}
                  />
                  <button className="secondary-button" disabled={busy}>
                    Search
                  </button>
                </form>
                <div className="mt-4 space-y-2">
                  {messages.map((item) => (
                    <button
                      key={item.id}
                      className="block w-full rounded-xl bg-[#f4f4f0] p-4 text-left"
                      disabled={busy}
                      onClick={() =>
                        void run(async () =>
                          setMessage(
                            await requestJson(
                              `/api/connectors/gmail/messages/${encodeURIComponent(item.id)}`,
                            ),
                          ),
                        )
                      }
                    >
                      <p className="truncate text-xs text-black/55">
                        {item.from}
                      </p>
                      <p className="mt-1 truncate text-sm font-medium">
                        {item.subject || "(No subject)"}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs leading-5 text-black/60">
                        {item.text}
                      </p>
                    </button>
                  ))}
                </div>
                {message && (
                  <article className="mt-5 rounded-xl border border-black/10 p-4">
                    <h3 className="font-medium break-words">
                      {message.subject || "(No subject)"}
                    </h3>
                    <p className="mt-2 text-xs break-words text-black/55">
                      From: {message.from}
                      <br />
                      To: {message.to}
                      <br />
                      {message.date}
                    </p>
                    <p className="mt-4 text-sm leading-6 break-words whitespace-pre-wrap">
                      {message.text}
                    </p>
                    <p className="mt-4 text-xs text-black/50">
                      Untrusted email content · Plain text only · May be
                      truncated · Attachments are not opened
                    </p>
                  </article>
                )}
              </section>
              <form
                onSubmit={compose}
                className="mt-7 space-y-4 rounded-2xl border border-black/10 bg-white p-5"
              >
                <h2 className="font-medium">Prepare an email</h2>
                <p className="text-xs text-black/55">
                  From {status.connection.email}. One recipient; no attachments
                  in this version.
                </p>
                <label className="field-label">
                  To
                  <input
                    className="field mt-2"
                    name="to"
                    type="email"
                    maxLength={254}
                    required
                    disabled={busy}
                  />
                </label>
                <label className="field-label">
                  Subject
                  <input
                    className="field mt-2"
                    name="subject"
                    maxLength={200}
                    required
                    disabled={busy}
                  />
                </label>
                <label className="field-label">
                  Message
                  <textarea
                    className="field mt-2 min-h-36"
                    name="body"
                    maxLength={6000}
                    required
                    disabled={busy}
                    rows={6}
                  />
                </label>
                <button className="primary-button" disabled={busy}>
                  Prepare for review · does not send
                </button>
              </form>
            </>
          )}
        </>
      )}
      {review && (
        <section
          aria-labelledby="review-heading"
          className="mt-7 rounded-2xl border-2 border-[#64765a] bg-white p-5 sm:p-7"
        >
          <p className="eyebrow">Explicit approval required</p>
          <h2 id="review-heading" className="mt-2 text-xl font-semibold">
            Review this exact email
          </h2>
          <dl className="mt-5 space-y-2 text-sm break-words">
            <div>
              <dt className="inline font-medium">From: </dt>
              <dd className="inline">{review.sender}</dd>
            </div>
            <div>
              <dt className="inline font-medium">To: </dt>
              <dd className="inline">{review.to}</dd>
            </div>
            <div>
              <dt className="inline font-medium">Subject: </dt>
              <dd className="inline">{review.subject}</dd>
            </div>
          </dl>
          <p className="mt-5 rounded-xl bg-[#f4f4f0] p-4 text-sm leading-6 break-words whitespace-pre-wrap">
            {review.body}
          </p>
          <p className="mt-4 text-xs leading-5 text-black/60">
            Approving sends this email immediately through Gmail. Check the
            recipient and all details. Approval expires after 30 minutes. To
            edit, reject this version and prepare a new one.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              className="primary-button"
              disabled={busy || review.status !== "pending"}
              onClick={() =>
                void run(async () => {
                  const result = await requestJson<EmailAction>(
                    `/api/actions/${review.id}`,
                    "POST",
                    { decision: "approve", digest: review.digest },
                  );
                  setReview(null);
                  await refresh();
                  setNotice(
                    result.status === "sent"
                      ? "Gmail accepted the email. This does not confirm delivery to the recipient."
                      : (result.detail ?? `Email status: ${result.status}`),
                  );
                })
              }
            >
              Approve &amp; send email
            </button>
            <button
              disabled={busy}
              className="secondary-button"
              onClick={() =>
                void run(async () => {
                  await requestJson(`/api/actions/${review.id}`, "POST", {
                    decision: "reject",
                  });
                  setReview(null);
                  await refresh();
                  setNotice("Email rejected. Nothing was sent.");
                })
              }
            >
              Reject email
            </button>
            <button
              disabled={busy}
              className="secondary-button"
              onClick={() => setReview(null)}
            >
              Review later
            </button>
          </div>
        </section>
      )}
      <section className="mt-8">
        <h2 className="font-medium">Your email actions</h2>
        <p className="mt-1 text-xs leading-5 text-black/55">
          Latest 50 · An uncertain send is never retried automatically. Check
          Gmail’s Sent folder before creating another email.
        </p>
        {actions.length === 0 && (
          <div className="mt-4 rounded-2xl border border-dashed border-black/20 p-8 text-center text-sm text-black/55">
            No emails prepared yet. Ask Avatar to prepare one with Gmail
            enabled, or use the Gmail tab.
          </div>
        )}
        <div className="mt-4 space-y-3">
          {actions.map((action) => (
            <div
              key={action.id}
              className="rounded-xl border border-black/10 bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words">
                    {action.subject}
                  </p>
                  <p className="mt-1 text-xs break-words text-black/55">
                    To {action.to} · From {action.sender}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs ${action.status === "sent" ? "bg-[#e8ece3]" : "bg-[#f4f4f0]"}`}
                >
                  {action.status === "pending" && action.expiresAt < now
                    ? "expired"
                    : action.status}
                </span>
              </div>
              {action.detail && (
                <p className="mt-3 text-xs leading-5 text-amber-900">
                  {action.detail}
                </p>
              )}
              <p className="mt-2 text-[11px] text-black/45">
                {new Date(action.createdAt).toLocaleString()}
              </p>
              {action.status === "pending" && action.expiresAt > now && (
                <button
                  disabled={busy}
                  onClick={() => setReview(action)}
                  className="secondary-button mt-3"
                >
                  Review email
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
