import { object, textField, WorkspaceError } from "../workspace/validation.ts";
import type { EmailDraft } from "../tenancy/types.ts";
export function emailAddress(value: unknown) {
  const email = textField(value, "Email address", 254);
  if (
    !/^[A-Za-z0-9.!#$%&'*+\-/=?^_`{|}~]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$/.test(
      email,
    )
  )
    throw new WorkspaceError(
      "Use one valid email address without a display name.",
    );
  return email;
}
export function parseEmail(value: unknown): EmailDraft {
  const data = object(value);
  const subject = textField(data.subject, "Subject", 200);
  if (
    [...subject].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    )
  )
    throw new WorkspaceError("Subject cannot contain control characters.");
  return {
    to: emailAddress(data.to),
    subject,
    body: textField(data.body, "Email body", 6000),
  };
}
