# Avatar account verification and recovery

Updated: 14 October 2026 (Africa/Nairobi).

The local verification and password-reset flows are implemented and tested with
fake accounts and a mocked sender. **Live delivery is disabled.** Existing local
sign-in works as before; no real password, email-verification state or provider
credentials were changed during this build.

Open **Companies → Account help** to see the current setup status. The same link
is available on the sign-in screen. Account emails are separate from the employee
Gmail connector and never use its permissions or mailbox.

## What the flows do

When delivery is enabled, registration requires email verification before company
access. Existing unverified users must also verify, even if they already have a
session; their companies and data are preserved. Verification does not sign users
in automatically or grant a company role. Invitations still require matching
email, current issuer authority and an unused, unexpired code.

- Verification links expire after one hour and require a confirmation button.
- Reset links expire after 15 minutes. A successful reset consumes the token and
  signs out existing sessions. New passwords must have 12–128 characters.
- Link-request responses do not disclose whether an account exists or is already
  verified. Delivery runs outside the request, so provider latency is not exposed.
- Verification and reset share a limit of one queued email per recipient per
  minute and three per hour, with additional persistent local endpoint limits.
- Links carry tokens in a URL fragment, not a server URL query. The page removes
  the fragment, holds the token in memory and submits it in a POST body. Refreshing
  requires reopening the email link. Do not paste these links into chat.

Password hashing, verification and reset token handling use the installed Better
Auth library; Avatar supplies the delivery and access gates. See the official
[email/password reference](https://better-auth.com/docs/authentication/email-password)
and [email verification guidance](https://better-auth.com/docs/concepts/email).

## Before enabling live delivery

The current adapter supports Resend, but no Resend account or domain has been
created for Avatar. Enabling another provider requires an adapter and its own
verification. Do not reuse Noodle Seed credentials.

1. Choose an Avatar-owned domain and a dedicated sender, plus a monitored reply-to
   address. A personal Gmail address is not a sender domain you control.
2. Configure the provider's domain authentication and confirm its DNS checks pass.
   Review SPF, DKIM and DMARC before the first live send. Keep marketing separate
   from these transactional account emails.
3. Create a dedicated sending credential with the narrowest supported scope. Save
   it directly in the ignored `.env.local`; never send it through chat or GitHub.
4. Set the following variables, using your real verified addresses locally:

   ```text
   AVATAR_AUTH_EMAIL_PROVIDER=resend
   AVATAR_AUTH_EMAIL_API_KEY=<dedicated secret>
   AVATAR_AUTH_EMAIL_FROM=<verified sender address>
   AVATAR_AUTH_EMAIL_REPLY_TO=<monitored reply address>
   ```

5. Restart Avatar. **All unverified users will need a verification link before
   entering a company.** Request a link through Account help and complete it in
   your browser. Test inbox and spam-folder delivery using an account you control.
6. Complete a user-operated recovery test with a dedicated test account, including
   expiry/reuse failures, password-manager behavior and old-session revocation.
   Do not reset the founder's password merely to test the UI.

Leave `AVATAR_AUTH_EMAIL_PROVIDER=disabled` until ready. Unrelated OpenAI or Gmail
keys cannot enable delivery. Malformed enabled configuration fails closed.
The adapter uses the provider's fixed HTTPS
[send-email endpoint](https://resend.com/docs/api-reference/emails/send-email);
it does not accept caller-selected destinations or sender headers.

Current links point to `http://localhost:3000` and work only on the Mac running
Avatar. Enabling email does **not** enable public access. External pilots still
need hosted authentication/data, verified HTTPS URLs, secrets management and the
remaining [security gates](./SECURITY-REVIEW.md).

## Delivery and recovery behavior

When enabled, an encrypted outbox in `auth.sqlite` stores pending message content.
Recipient rate-limit keys are HMACs. A single local worker checks once per second
and processes at most five due jobs per pass. Normal failures get at most three
attempts, with 30- and 60-second delays and the same provider idempotency key.
Interrupted jobs resume with that key after restart; expired jobs are not sent.
Provider HTTP acceptance is not proof of inbox delivery.

Accepted, exhausted and expired jobs have their encrypted payload removed when
processed. Terminal metadata older than one day is cleaned on a subsequent enqueue;
this is not a guaranteed daily purge. Backups may retain older encrypted payloads.
The encryption key is derived from the local auth secret on the same Mac, so this
does not protect against a compromised host. Never rotate that secret casually.

This is a single-process development outbox, not a distributed delivery service.
An always-running worker, delivery/bounce/complaint monitoring and an operator
recovery procedure are still needed for hosting. If an email does not arrive,
check provider status and request a fresh link after the limit allows; never copy
encrypted queue payloads or tokens into support messages.

Gmail action emails retain their different safety rule: **never automatically
resend an uncertain approved business email**. Account-email retries do not change
that rule and are not connected to the model's tools.

## Verification and remaining limits

The full suite has 92 passing tests, including nine account-recovery tests covering
proof of ownership, hashed reset identifiers, expiry/replay, session revocation,
generic responses, recipient and endpoint limits, origin checks, sender validation,
encrypted queue persistence, stable retry keys and terminal payload cleanup.
The owner's Account help disabled state and return to Avatar were checked in the
browser; enabled browser flows and actual delivery still require setup and a
user-operated test account. No live emails or model requests were sent.

Successful-reset session revocation is tested. Crash/fault atomicity across Better
Auth's password update and session deletion is not established; hosted recovery
needs fault-injection and operational review. MFA/SSO, customer identities,
centralized rate limiting and complete authentication security telemetry remain
separate sprint work.
