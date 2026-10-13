"use client";

import { useState, type FormEvent } from "react";
import type { CompanyProfile } from "@/lib/workspace/types";

export function CompanyForm({
  profile,
  onSave,
}: {
  profile: CompanyProfile | null;
  onSave: (profile: CompanyProfile) => Promise<void>;
}) {
  const [name, setName] = useState(profile?.name ?? "");
  const [description, setDescription] = useState(profile?.description ?? "");
  const [timezone, setTimezone] = useState(
    profile?.timezone ?? "Africa/Nairobi",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await onSave({ name, description, timezone });
      setSaved(true);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not save company details.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl py-6 md:py-12">
      <p className="eyebrow">
        {profile ? "Your workspace" : "Start with your company"}
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        {profile ? "Company details" : "Give Avatar some context."}
      </h1>
      <p className="mt-3 text-sm leading-6 text-black/60">
        No industry template required. Tell Avatar who you are, then add the
        knowledge it should use.
      </p>
      <form
        onSubmit={submit}
        className="mt-7 space-y-5 rounded-2xl border border-black/10 bg-white p-5 md:p-7"
      >
        <div>
          <label className="field-label" htmlFor="company-name">
            Company or project name
          </label>
          <input
            id="company-name"
            className="field"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            maxLength={100}
            placeholder="e.g. Avatar"
            required
            disabled={busy}
          />
        </div>
        <div>
          <label className="field-label" htmlFor="company-description">
            What should Avatar know about your company?
          </label>
          <textarea
            id="company-description"
            className="field min-h-32"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setSaved(false);
            }}
            maxLength={2000}
            rows={4}
            placeholder="What you do, your team, and the work you want help with…"
            disabled={busy}
          />
          <p className="mt-1 text-xs text-black/50">
            Optional · {description.length}/2,000 characters
          </p>
        </div>
        <div>
          <label className="field-label" htmlFor="company-timezone">
            Timezone
          </label>
          <input
            id="company-timezone"
            className="field"
            value={timezone}
            onChange={(e) => {
              setTimezone(e.target.value);
              setSaved(false);
            }}
            maxLength={80}
            required
            disabled={busy}
          />
          <p className="mt-1 text-xs text-black/50">
            Use a timezone such as Africa/Nairobi or Europe/London.
          </p>
        </div>
        <p className="rounded-xl bg-[#f4f4f0] p-3 text-xs leading-5 text-black/65">
          Saved on this Mac. Company details and relevant memory excerpts are
          sent to OpenAI when you chat. Do not add passwords, API keys, or
          sensitive client data during this prototype.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-800">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="text-sm text-emerald-800">
            Company details saved.
          </p>
        )}
        <button
          className="primary-button w-full"
          disabled={busy || !name.trim()}
        >
          {busy
            ? "Saving…"
            : profile
              ? "Save company details"
              : "Create local workspace"}
        </button>
      </form>
    </div>
  );
}
