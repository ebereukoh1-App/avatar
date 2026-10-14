"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { requestJson } from "@/lib/workspace/client";

export function AccountHelp({ mode }: { mode: "help" | "verify" | "reset" }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const capturedToken = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    capturedToken.current ??=
      new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    const value = capturedToken.current;
    // Keep recovery secrets out of history/referrers and out of persistent storage.
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname);
    requestJson<{ enabled: boolean }>("/api/account/status")
      .then((result) => {
        if (active) {
          setEnabled(result.enabled);
          setToken(value.length <= 4096 ? value : "");
        }
      })
      .catch(() => {
        if (active)
          setError(
            "Account help is unavailable. Check that Avatar is running locally and reload.",
          );
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setInterval(
      () => setCooldown((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [cooldown]);

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const purpose = String(data.get("purpose"));
      await requestJson(
        `/api/auth/${purpose === "verify" ? "send-verification-email" : "request-password-reset"}`,
        "POST",
        { email: String(data.get("email")) },
      );
      setNotice(
        "If an eligible account exists, an email will arrive shortly. Check your inbox and spam folder. Requests are limited to three emails per hour.",
      );
      setCooldown(60);
    } catch {
      setError("Could not request a link. Please wait a minute and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (mode === "reset" && data.get("password") !== data.get("confirmation")) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await requestJson(
        mode === "verify" ? "/api/account/verify" : "/api/auth/reset-password",
        "POST",
        mode === "verify"
          ? { token }
          : { token, newPassword: String(data.get("password")) },
      );
      setToken("");
      setDone(true);
      setNotice(
        mode === "verify"
          ? "Your email is verified. You can now sign in to Avatar."
          : "Your password has been reset and existing sessions have been signed out. Sign in with your new password.",
      );
    } catch {
      setError(
        "This link could not be used. It may be invalid, expired or already used. Request a new link; do not share the old one.",
      );
    } finally {
      setBusy(false);
    }
  }
  const title =
    mode === "verify"
      ? "Verify your email."
      : mode === "reset"
        ? "Reset your password."
        : "Account help.";
  return (
    <main className="min-h-dvh bg-[#f4f4f0] px-5 py-10 text-[#171714] sm:py-16">
      <div className="mx-auto max-w-xl">
        <div className="mb-10 flex items-center gap-3">
          <div className="avatar-mark">A</div>
          <p className="font-semibold">Avatar</p>
        </div>
        <p className="eyebrow">Secure account access</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h1>
        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="mt-5 rounded-xl bg-white p-4 text-sm leading-6"
          >
            {notice}
          </p>
        )}
        {enabled === null && !error && (
          <p role="status" className="mt-5 text-sm">
            Checking account email setup…
          </p>
        )}
        {enabled === false && (
          <div className="mt-6 rounded-2xl border border-black/10 bg-white p-6 text-sm leading-6">
            <h2 className="font-semibold">
              Email delivery is not connected yet.
            </h2>
            <p className="mt-2">
              Verification and password recovery need an Avatar-owned sender
              domain and a dedicated email service. Your existing local sign-in
              is unchanged. No recovery email can be sent yet.
            </p>
            <p className="mt-3 text-black/60">
              Keep your password in your password manager. Your Gmail connector
              is separate and cannot reset your Avatar password.
            </p>
          </div>
        )}
        {enabled && !done && mode === "help" && (
          <form
            onSubmit={requestLink}
            className="mt-6 space-y-5 rounded-2xl border border-black/10 bg-white p-6"
          >
            <label className="field-label">
              Account email
              <input
                className="field mt-2"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                disabled={busy}
              />
            </label>
            <label className="field-label">
              What do you need?
              <select className="field mt-2" name="purpose" disabled={busy}>
                <option value="reset">Reset my password</option>
                <option value="verify">Verify my email address</option>
              </select>
            </label>
            <button
              className="primary-button w-full"
              disabled={busy || cooldown > 0}
            >
              {busy
                ? "Requesting…"
                : cooldown
                  ? `Wait ${cooldown}s before requesting again`
                  : "Send account link"}
            </button>
            <p className="text-xs leading-5 text-black/55">
              Verification links expire after 1 hour; reset links after 15
              minutes. No account details are revealed by this form.
            </p>
          </form>
        )}
        {enabled &&
          !done &&
          mode !== "help" &&
          (token ? (
            <form
              onSubmit={finish}
              className="mt-6 space-y-5 rounded-2xl border border-black/10 bg-white p-6"
            >
              {mode === "verify" ? (
                <p className="text-sm leading-6">
                  Confirm that you want to verify the email address associated
                  with this link. This does not sign you in or change your
                  company role.
                </p>
              ) : (
                <>
                  <label className="field-label">
                    New password
                    <input
                      className="field mt-2"
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      disabled={busy}
                    />
                  </label>
                  <label className="field-label">
                    Confirm new password
                    <input
                      className="field mt-2"
                      name="confirmation"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      disabled={busy}
                    />
                  </label>
                  <p className="text-xs leading-5 text-black/55">
                    Use a unique password of 12–128 characters. A successful
                    reset signs out existing sessions.
                  </p>
                </>
              )}
              <button className="primary-button w-full" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : mode === "verify"
                    ? "Verify email"
                    : "Reset password"}
              </button>
            </form>
          ) : (
            <p className="mt-6 text-sm leading-6">
              Open the full link from your email. If you refreshed this page,
              reopen the link or request a new one.
            </p>
          ))}
        <div className="mt-7 flex flex-wrap gap-5 text-sm underline">
          <Link href="/">Return to Avatar</Link>
          {mode !== "help" && (
            <Link href="/account/help">Request a new link</Link>
          )}
        </div>
        <p className="mt-8 text-xs leading-5 text-black/50">
          Local prototype · Never paste verification links, reset links or
          passwords into chat. Email setup does not enable public access.
        </p>
      </div>
    </main>
  );
}
