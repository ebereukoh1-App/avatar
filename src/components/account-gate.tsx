"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "@/lib/auth/client";
import { requestJson } from "@/lib/workspace/client";
import { CompanyForm } from "./company-form";
import type { Membership, SessionInfo, Viewer } from "@/lib/tenancy/types";

function openCompany(companyId: string) {
  // Full navigation discards private chats and mailbox state from the previous company.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Clear private client state across company boundaries.
  window.location.assign(`/?company=${encodeURIComponent(companyId)}`);
}

export function goToCompanies() {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Auth/company changes must discard all prior employee state.
  window.location.assign("/");
}

export function AccountGate({
  children,
}: {
  children: (viewer: Viewer, company: Membership) => ReactNode;
}) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [invitation, setInvitation] = useState("");

  useEffect(() => {
    let active = true;
    requestJson<SessionInfo>("/api/session")
      .then((data) => {
        if (!active) return;
        setSession(data);
        setSelected(new URL(window.location.href).searchParams.get("company"));
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    try {
      const result = signup
        ? await authClient.signUp.email({
            email,
            password,
            name: String(form.get("name")),
          })
        : await authClient.signIn.email({ email, password });
      if (result.error)
        throw new Error(
          signup
            ? "Could not create this account. Use a new email and a password of 12–128 characters, or sign in to your existing account."
            : "Could not sign in. Check your email and password, or wait a minute if you have tried several times.",
        );
      goToCompanies();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }
  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await requestJson<{ companyId: string }>(
        "/api/invitations/accept",
        "POST",
        { token: invitation },
      );
      openCompany(result.companyId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join company.");
    } finally {
      setBusy(false);
    }
  }

  const company = session?.companies.find(
    (item) => item.companyId === selected,
  );
  if (session?.viewer && company) return children(session.viewer, company);

  return (
    <main className="min-h-dvh bg-[#f4f4f0] px-5 py-10 text-[#171714] sm:py-16">
      <div className="mx-auto max-w-xl">
        <div className="mb-10 flex items-center gap-3">
          <div className="avatar-mark">A</div>
          <div>
            <p className="font-semibold">Avatar</p>
            <p className="text-xs text-black/55">Your company, connected.</p>
          </div>
        </div>
        {error && (
          <p
            role="alert"
            className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"
          >
            {error}
          </p>
        )}
        {!session ? (
          <p role="status">
            {error
              ? "Check that Avatar is running on localhost:3000, then reload."
              : "Opening Avatar…"}
          </p>
        ) : !session.viewer ? (
          <>
            <p className="eyebrow">Employee workspace</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight">
              {signup ? "Make space for your work." : "Welcome back."}
            </h1>
            <p className="mt-4 text-sm leading-6 text-black/60">
              One company memory. Your own conversations and connections. Sign
              in to continue.
            </p>
            <form
              onSubmit={authenticate}
              className="mt-7 space-y-5 rounded-2xl border border-black/10 bg-white p-6"
            >
              {signup && (
                <label className="field-label">
                  Your name
                  <input
                    name="name"
                    autoComplete="name"
                    className="field mt-2"
                    required
                    maxLength={100}
                    disabled={busy}
                  />
                </label>
              )}
              <label className="field-label">
                Email
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  className="field mt-2"
                  required
                  maxLength={254}
                  disabled={busy}
                />
              </label>
              <label className="field-label">
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={signup ? "new-password" : "current-password"}
                  className="field mt-2"
                  required
                  minLength={12}
                  maxLength={128}
                  disabled={busy}
                />
              </label>
              {signup && (
                <p className="text-xs leading-5 text-black/55">
                  Use a unique password with at least 12 characters. Save it in
                  your password manager; password recovery is not available in
                  this local prototype.
                </p>
              )}
              <button className="primary-button w-full" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : signup
                    ? "Create employee account"
                    : "Sign in"}
              </button>
              <button
                type="button"
                className="w-full text-sm underline"
                disabled={busy}
                onClick={() => {
                  setSignup(!signup);
                  setError("");
                }}
              >
                {signup
                  ? "Already have an account? Sign in"
                  : "New to Avatar? Create an account"}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow">Signed in as {session.viewer.email}</p>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight">
                  Choose your company.
                </h1>
              </div>
              <SignOut />
            </div>
            <p className="mt-3 text-sm leading-6 text-black/60">
              Each company has its own memory and team. Chats and Gmail stay
              private to the employee who connects them.
            </p>
            <div className="my-6 space-y-3">
              {session.companies.map((item) => (
                <button
                  key={item.companyId}
                  onClick={() => openCompany(item.companyId)}
                  className="flex w-full items-center justify-between rounded-xl border border-black/10 bg-white p-5 text-left"
                >
                  <span className="font-medium">{item.name}</span>
                  <span className="text-xs text-black/55">{item.role} →</span>
                </button>
              ))}
            </div>
            <button
              className="secondary-button"
              onClick={() => setCreating(!creating)}
            >
              {creating ? "Cancel company setup" : "+ Create a company"}
            </button>
            {creating && (
              <CompanyForm
                profile={null}
                onSave={async (profile) => {
                  const result = await requestJson<{ companyId: string }>(
                    "/api/companies",
                    "POST",
                    profile,
                  );
                  openCompany(result.companyId);
                }}
              />
            )}
            <form
              onSubmit={join}
              className="mt-8 rounded-2xl border border-black/10 bg-white p-5"
            >
              <label className="field-label" htmlFor="invite">
                Have an invitation code?
              </label>
              <input
                id="invite"
                className="field"
                value={invitation}
                onChange={(e) => setInvitation(e.target.value)}
                maxLength={100}
                required
                disabled={busy}
                autoComplete="off"
              />
              <p className="mt-2 text-xs leading-5 text-black/55">
                Use the code your company owner or admin shared with you. Your
                account email must match the invitation.
              </p>
              <button
                className="secondary-button mt-4"
                disabled={busy || !invitation.trim()}
              >
                Join company
              </button>
            </form>
          </>
        )}
        <p className="mt-8 text-xs leading-5 text-black/50">
          Local development only · Data stays on this Mac except content you
          explicitly send to connected services. Email addresses are not yet
          verified. Do not use this prototype for sensitive business data.
        </p>
      </div>
    </main>
  );
}

export function SignOut() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <button
        className="secondary-button whitespace-nowrap"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const result = await authClient.signOut();
            if (result.error) throw new Error();
            goToCompanies();
          } catch {
            setError("Sign-out failed. Try again.");
            setBusy(false);
          }
        }}
      >
        Sign out
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
