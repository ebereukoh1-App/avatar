# Avatar local security review

Reviewed: 13 October 2026 (Africa/Nairobi).

Avatar now has an owner/admin audit viewer and broader local audit coverage for
company changes, team access, company memory and private Gmail activity. The
review tightened audit accuracy and failure handling. Avatar remains a
loopback-only prototype: this is a scoped code review and regression test pass,
not an independent penetration test, compliance certification or release approval.

## Audit history access and coverage

Open **Audit history** in the workspace navigation while signed in as an Owner or
Admin. Filter Company, Team, Memory or My Gmail; refresh for new records or load
older activity in pages of 25. Times use the company timezone. The API derives the
user from the signed-in session, rechecks current company membership and manager
permissions, and applies privacy filters before pagination. Client-supplied actor,
company, limit and unknown filter parameters are rejected.

| Activity                                                                    | Visible to                                     | Recorded information                                                                                                  |
| --------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Company creation and profile updates                                        | Current company owners/admins                  | Acting user, event and time; no profile contents                                                                      |
| Invitations, joining, removal and role changes                              | Current company owners/admins                  | Actor, invitation/target references and relevant old/new roles; no invitation secrets or recipient email              |
| Note writes, import lifecycle, source enable/pause/removal                  | Current company owners/admins                  | Actor, operation reference, safe note/source references and outcome; no document text, filenames or website addresses |
| Gmail connect/disconnect, search and message read                           | The mailbox owner, if currently an owner/admin | Safe event and outcome; no tokens, queries, recipients, subjects or message bodies                                    |
| Email proposals, approval claims, rejection, cancellation and send outcomes | The action owner, if currently an owner/admin  | Action reference, event, time and fixed reason codes; no draft contents or provider error bodies                      |

Employees retain their own **My approvals** action list but do not get the
manager audit screen. Managers cannot use audit history to inspect another
employee's Gmail activity. Unknown event types are hidden until explicitly
reviewed and added to the visibility catalog. Allowed details are projected on
both write and read, including legacy records. The endpoint is read-only and
returns `no-store` and `nosniff` headers.

User actions retain the acting user ID. Display names come from the current
account record, not a historical snapshot. Automatic access cancellations and
interrupted-send recovery display **System**; access cancellations also retain the
initiating manager reference. These private events remain scoped to the affected
mailbox, while the corresponding team role/removal event is company-visible.

## Outcome and recovery rules

Company/team changes and Gmail connection, proposal, approval, rejection,
cancellation and send-status changes commit together with their audit records in
the tenant database. If an audit insert fails, those database changes roll back.
External email delivery cannot be rolled back by a database transaction.

Memory uses separate databases, and Gmail reads involve a remote provider. Their
audit records therefore use paired **Started** and **Completed**, **Failed** or
**Unchanged** outcomes with one operation ID. An intent is saved before work
starts. If the intent cannot be saved, the operation does not run. If a memory
write succeeds but recording its outcome fails, Avatar says the change may have
been saved and asks the user to refresh before retrying. A start without an
outcome is not proof of either success or failure. Unchanged marks a stale import
failure callback that did not alter a source.

**Gmail accepted email** means the send endpoint returned success; it does not
prove inbox delivery. Approval is bound to the exact draft and current mailbox,
claimed once in a transaction, and expires. Uncertain sends are never retried
automatically. Check Gmail Sent before any manual recovery. The model has search,
read and proposal tools, but no approve/send tool. Retrieved email, website and
document contents do not authorize actions.

## Findings fixed in this increment

| Finding                                                                      | Change and verification                                                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Some Gmail changes could persist without their audit insert                  | Connect, disconnect, proposal, rejection and final status now use transactions. Fault-injection tests confirm rollback. Existing approval-claim rollback is also tested. |
| Send completion logged even when no matching action transitioned             | Audit only after a scoped state transition. Tests reject ghost, duplicate and late contradictory outcomes.                                                               |
| Interrupted sends and role/disconnect cancellations lacked individual events | Record one event per transition, with fixed reason codes. Repeated recovery reads do not duplicate it.                                                                   |
| Accepting a second invitation could falsely log another join                 | Log joining only when a membership is actually inserted. Invitations still never change an existing member's role.                                                       |
| Shared-memory changes and Gmail reads lacked safe traces                     | Add intent/outcome events without business content or credentials; test missing audit storage before and after memory mutation.                                          |
| Refreshed Gmail token lifetime accepted non-positive values                  | Reject zero/negative lifetimes before the mailbox request; mocked-provider tests cover both.                                                                             |

## Reviewed boundaries

The regression suite covers company and user scoping, the role matrix, stale role
edits, invitation issuer authority, Viewer revocation, private chat/mail/action
isolation, encrypted connector tokens, one-time session-bound OAuth state,
approval replay/concurrency, send timeouts and unknown outcomes. No external email
was sent during this review; Gmail tests use fake credentials and providers.

The existing website importer validates public DNS addresses, pins the selected
address, revalidates redirects, checks robots rules and bounds fetched data.
Document import has file, extraction and character limits. Tests continue to
cover unsafe redirects, private addresses, Markdown imports and review-before-use.
Local/origin guards, bounded JSON requests and sanitized API errors are also
covered. The unauthenticated audit endpoint returned HTTP 401 with a generic
sign-in message and no-cache headers in the running preview.

Verification: **83 tests passed**, including 15 new audit/security tests; lint,
TypeScript and formatting passed. The production build passed. The authenticated
browser walkthrough remains unverified in this increment because the retained
preview tab was on an error page and browser policy blocked its automated reload.
The local server responded HTTP 200. Refreshing the preview manually is needed
before the visual check can continue.

No dependency versions changed. `npm audit --omit=dev` returned zero reported
runtime vulnerabilities. The full audit still reports five high-severity package
entries in one development-only chain ending in `braces`, for
[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm).
The registry proposes a major lint-config downgrade, not a safe in-place fix;
it was not applied. Avoid untrusted lint/glob configuration and recheck before
sharing the development environment. A clean dependency audit is not proof that
the application has no vulnerabilities.

## Gates before external pilots

1. **Verified identity and recovery.** Local sign-up does not verify ownership of
   email addresses. Invitation matching alone is not adequate identity proof.
   Add verified email, recovery, appropriate MFA/SSO and a complete multi-account
   browser walkthrough before external users join.
2. **Hosted data and secrets.** Keep production workspace requests disabled until
   hosted authentication, tenant-aware storage, managed secrets, transport
   security, backup/restore and deployment settings are verified. Filesystem
   access can bypass the local application boundary; local content databases are
   not encrypted at rest. Connector encryption keys remain on the same machine.
3. **Durable security telemetry.** This SQLite history is not tamper-resistant.
   There is no retention policy, export, independent log sink, security alerting
   or central abuse monitoring. Auth attempts, denied authorization, OAuth
   attempts, token refreshes, private chat/model calls and automatic import-lease
   expiry are not comprehensively represented here. Failed validation before an
   operation begins is not logged. Older memory/read events are not backfilled.
4. **Central limits and complete traces.** Existing auth/chat/import/proposal
   limits are local. Add distributed limits, durable job tracing and bounded
   recovery before background workflows or public customer channels. There is
   no cross-database atomic outcome guarantee for memory operations.
5. **Live connector consent and isolation checks.** Complete Avatar-owned Google
   OAuth setup, consent and an explicitly approved live Gmail test. Removing
   local credentials does not revoke Google's grant or recall an in-flight send.
6. **Customer and memory boundaries.** Current shared memory is internal and
   company-wide. Public/customer/department scopes, verified customer identities
   and adversarial retrieval/tool evaluations remain required before channels
   expose company knowledge externally.

## Local data preservation

Before restarting with the audit upgrade, a consistent SQLite backup was made
with `VACUUM INTO` under the ignored `.avatar-data/backups/` directory and file
permissions set to owner-only. Company/member counts were one/one and the tenant
foreign-key check was clear. Tests use temporary or in-memory databases. Actual
company memberships, documents, website sources, mailbox settings and secrets
were not edited for these tests. Local data and backups are not committed.
