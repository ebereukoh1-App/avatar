# Avatar 30-day sprint and progress map

Updated: 14 October 2026 (Africa/Nairobi). Independent personal project.

[Full original checklist](./SPRINT-ORIGINAL.md) · [Build guide](../README.md) · [Memory guide](./MEMORY-SOURCES.md) · [Gmail setup](./GMAIL-SETUP.md) · [Account email](./ACCOUNT-EMAIL.md) · [Security review](./SECURITY-REVIEW.md)

## The promise

One conversational company assistant for employees, with company memory,
permission-controlled actions and workflows, plus separate customer-facing
channels. Industry-agnostic; Kenya is the initial market, not an industry restriction.

The 30-day goal is a working pilot product with **three businesses using it**.
This is a target, not a claim of production readiness or a guaranteed deadline.

## Progress map

| Stage                   | Original days | Verified position                                                                                 | Gate to finish                                                                                              |
| ----------------------- | ------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Foundation              | 1–5           | Local sign-in, roles, isolation and audit viewer built; opt-in verification/recovery code tested. | Live email setup, production data/deployment, multi-account walkthrough, centralized limits and monitoring. |
| Company memory          | 6–10          | Local documents, bounded website imports, review and cited retrieval built.                       | Memory scopes, semantic retrieval and 50-case memory evaluation.                                            |
| Connectors and actions  | 11–15         | Local Gmail read/search, approved send and private audit traces built; not live connected.        | Owner OAuth consent, live verification, connector contract, second tool and durable recovery.               |
| Workflows               | 16–20         | Not built                                                                                         | Versioned definitions, builder, durable runs, templates and safe conversational drafts.                     |
| Channels and onboarding | 21–25         | Not built                                                                                         | Customer boundary and widget, verified identities, WhatsApp, guided setup and contextual suggestions.       |
| Delegation and pilots   | 26–30         | Not built                                                                                         | Bounded handoffs, adversarial checks and three verified pilot companies.                                    |

Sequence: **foundation → permissioned memory → approved actions → durable workflows → channels/onboarding → pilots**.
Work has happened out of order: later local features do not mean the earlier
production gates are complete. Day numbers below preserve the agreed sequence;
they are not a claim that a particular calendar day is finished. No fabricated completion percentage.

### Status legend

- **Partial:** some acceptance criteria exist; remaining work is explicit.
- **Local:** implemented and checked locally, not independently proven in a deployed pilot.
- **Setup needed:** code exists but an account, consent or deployment step is outstanding.
- **Next:** the bounded step being worked on in this session.
- **Planned:** not yet implemented.
- **Deferred:** explicitly postponed or outside this release.

## Today: audit browser check and account recovery (Days 3 and 5)

- [x] Check the refreshed owner's Audit history: Company created event, actor, company timezone, filters and refresh.
- [x] Confirm My Gmail has an honest empty state; leave actual workspace data unchanged.
- [x] Add Account help, verification and reset pages with expiring links and explicit confirmation.
- [x] Add opt-in dedicated account email delivery, separate from the Gmail connector.
- [x] Enforce verified identity at company boundaries when the sender is enabled, including older sessions.
- [x] Add generic link-request responses, recipient limits and bounded encrypted-outbox retries.
- [x] Test reset expiry/reuse and existing-session revocation using fictional accounts and a mocked sender.
- [x] Back up auth and tenant databases; verify both backups before restarting.
- [x] Check the disabled Account help screen and preserved signed-in access in the browser.
- [x] Run 92 tests, lint, TypeScript, formatting and production build; runtime dependency audit remains clear.
- [ ] Configure an Avatar-owned sender domain and dedicated provider credential with the owner's approval.
- [ ] Verify live delivery and complete user-operated verification/recovery and multi-account role browser checks.

Live delivery stays **disabled**, and existing local sign-in is unchanged. No real
emails or model requests were sent; no password, company role or imported source
was changed for testing. Nine new tests cover proof of ownership, safe links,
generic responses, rate limits, session revocation, encrypted queuing and retry
cleanup. The [account email guide](./ACCOUNT-EMAIL.md) explains setup, behavior and
remaining hosting gates. This is local implementation, not completed production
authentication or a live pilot.

### Previous increment: audit history and security review (Days 5 and 15)

- [x] Add an owner/admin audit screen with Company, Team, Memory and My Gmail filters.
- [x] Enforce current manager permissions, company isolation and private mailbox activity at the server.
- [x] Add stable 25-record pagination, safe metadata projection and fail-closed visibility for unknown events.
- [x] Trace shared-memory operations and Gmail reads without business content or credentials.
- [x] Make Gmail database changes and audit inserts atomic; prevent ghost/duplicate send outcomes.
- [x] Record interrupted sends and cancelled pending actions, preserving no-automatic-resend behavior.
- [x] Review existing role/auth/import/action boundaries and document remaining release gates.
- [x] Run 83 automated tests, lint, TypeScript, formatting and production build.
- [x] Recheck dependency audits: zero runtime vulnerabilities; known development-only advisory remains.
- [x] Back up local tenant data before restart; verify unauthenticated audit requests return 401.
- [x] Complete the authenticated owner audit walkthrough after the user's refresh (14 October follow-up).

Fifteen new tests cover audit permissions, privacy, filters/pagination, safe legacy
records, fault-injected rollback, truthful outcomes, memory intent/outcome gaps,
Gmail read traces and refreshed-token expiry. All use isolated data and mocked
providers. The original browser check was blocked on a retained error page. The
14 October follow-up verified the owner's Company and My Gmail filters and
refresh after the user reloaded it. Full multi-account checks remain outstanding.
No real emails or model requests were sent, and no actual workspace data was
changed for tests.

Memory and remote-read operations keep a durable start before work, followed by
an outcome. A missing outcome must be investigated before retrying. The local
history is not tamper-proof and is not a complete security telemetry system.
See the [review](./SECURITY-REVIEW.md) for exact coverage and production gates.

### Previous increment: website input and Markdown upload fixes (Days 6–7)

- [x] Accept domains and `www.` addresses without requiring a typed `https://`.
- [x] Trim surrounding whitespace and preserve explicit HTTP/HTTPS addresses.
- [x] Handle safe www/non-www robots redirects and HTTP-to-HTTPS upgrades.
- [x] Keep robots disallow, public-DNS checks, redirect limits and private-network protections.
- [x] Make `.md`, uppercase `.MD` and `.markdown` support explicit in the picker.
- [x] Test Markdown multipart upload, extraction and review with varied browser MIME types.
- [x] Verify the browser accepts `www.noodleseed.com` and selects a `.md` file.
- [x] Live-test the exact `www.noodleseed.com` importer without saving a new source.

The live test followed the site's canonical redirect and extracted one page from
`https://noodleseed.com/` (3,600 characters at verification time). Browser checks
did not create, enable, remove or change any existing company sources. Markdown
extraction/review tests use isolated databases; selecting README.md in the picker
was cancelled before upload. No model credits were used.

Verification: 68 automated tests, lint, TypeScript, formatting and production
build passed. Five new tests cover input normalization, Markdown upload/review,
scheme-less crawling, canonical redirects and unsafe redirect rejection.

### Previous increment: admin permissions and team role changes (Day 3)

- [x] Add delegated Admin access with owner-only appointment/removal of admins.
- [x] Allow admins to manage Employee/Viewer roles and company details.
- [x] Protect the owner and reject self-edits, peer-admin changes and cross-company access.
- [x] Confirm role edits explicitly; reject stale edits and refresh current permissions.
- [x] Atomically revoke local Gmail/OAuth and pending actions on Viewer downgrade.
- [x] Invalidate stale invitations and recheck the invitation issuer's authority.
- [x] Record actor, target and old/new role in the local audit table.
- [x] Preserve existing data through the migration; keep a private pre-upgrade backup.
- [x] Run 63 tests, lint, TypeScript, formatting and production build.
- [x] Recheck runtime dependencies: zero audit vulnerabilities; no dependency changes.
- [x] Inspect the signed-in owner's Team screen, Admin selector and protected owner account.

Verification: 63 automated tests passed (10 new admin/role tests). Checks include
the role matrix, stale edits, private chat/mail isolation, Viewer revocation,
invitation authority, migration preservation and rollback after a simulated audit
write failure. The owner's browser screen was checked; a full multi-account
role-changing browser walkthrough is not yet verified. No test accounts,
invitations or role changes were made in the actual workspace.

The existing local company/member counts remain one/one; foreign-key checks pass.
A private pre-admin-upgrade tenant backup is under the ignored
`.avatar-data/backups/` directory. No messages were sent and no model credits were
used. Personal GitHub destination: private `ebereukoh1-App/avatar` (Ebiiii).

Admins cannot access another member's private chats, Gmail or approvals. Removing
access cannot recall already-started external requests. Ownership transfer is not
implemented. Viewer remains an internal team role, **not an external customer**.

### Previous increment: sprint recovery and Viewer access

- [x] Recover the original detailed sprint from this chat.
- [x] Reconcile it with the repository; preserve all 30 days in the full checklist.
- [x] Add viewer invitations and read-only permissions (Day 3 increment).
- [x] Verify server-side denial of memory changes, Gmail connection and action approval by viewers.
- [x] Verify existing company records and invitations survive the role migration.
- [x] Run checks/build and inspect the Team interface in the browser.
- [x] Recheck the runtime dependency audit: zero vulnerabilities.

Previous verification: 53 automated tests passed, including six new role/migration tests;
lint, TypeScript, formatting and production build passed. The signed-in owner's
Team screen and Viewer invitation selector were checked in the browser. A real
viewer login/browser walkthrough is still unverified; authorization was tested in
isolated databases, not by creating accounts or invitations in your workspace.
The existing local company/member counts are unchanged and the database foreign-key
check passes. A private pre-upgrade tenant backup is kept under the ignored
`.avatar-data/backups/` directory. No messages were sent and no model credits were used.

Viewers may ask questions and save their own private chats; read-only refers to
company data and external actions. Admin delegation and role editing were added
in the current increment above; ownership transfer remains out of scope.

## The 30-day checklist at a glance

The [original detailed checklist](./SPRINT-ORIGINAL.md) preserves every outlined
task and acceptance target. This table records the current evidence and next gap.

| Day | Original deliverable                         | Status and next acceptance requirement                                                                                                                                                                                                                                                                  |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Repository, deployment and application shell | **Partial.** Personal GitHub, Next.js, editor settings, README and secret exclusions exist. Supabase/Vercel, a deployed sign-in URL, 2FA verification and the original PR exercise are not verified.                                                                                                    |
| 2   | Multi-company data model                     | **Partial.** People, companies, membership, invitations, conversations, memory, connections, approvals and audit data exist locally. Customer/workflow entities and managed PostgreSQL/RLS remain. Current tenant isolation uses server checks and separate SQLite stores, not RLS.                     |
| 3   | Authentication and permissions               | **Partial/setup needed.** Roles, isolation and opt-in verification/recovery flows tested locally. Live email is disabled pending a dedicated sender; live verification/recovery, multi-account browser checks, MFA/SSO and hosted auth remain.                                                          |
| 4   | Internal chat shell                          | **Partial/local.** Conversation history, new/private chats, streaming and responsive layout exist. Rich Markdown, manual rename, message attachment flow and per-message author metadata still need checking/implementation.                                                                            |
| 5   | Security and foundation review               | **Partial/local.** Manager audit viewer and scoped review exist; owner browser check passed; full suite now has 92 passing tests. Centralized limits, full security telemetry, monitoring and production identity/configuration remain.                                                                 |
| 6   | Website crawling                             | **Local adaptation.** Public static pages, same-origin crawl up to five pages, robots rules, SSRF checks, source details, status and refresh exist. No durable background crawl jobs, cancel control or external crawler webhooks yet.                                                                  |
| 7   | Document ingestion                           | **Partial/local.** PDF/DOCX/TXT/Markdown extraction, chunks, source/page references, deletion and re-upload exist. No embeddings, OCR or stored original documents.                                                                                                                                     |
| 8   | Retrieval and citations                      | **Partial/local.** Company-filtered keyword retrieval, source links and stored answer citations exist. Add full permission filtering and evidence-based answer-quality evaluation; do not equate unit tests with factual accuracy.                                                                      |
| 9   | Memory scopes                                | **Planned.** Public, company, team, employee, customer and operational scopes. Currently imported knowledge is company-wide internal memory; private chat is not private-document scoping.                                                                                                              |
| 10  | Memory evaluation                            | **Planned.** At least 50 dedicated cases covering public/internal, stale/conflicting/deleted sources, injection, absent evidence and similarly named tenants. Existing general tests do not satisfy this target.                                                                                        |
| 11  | Agent runtime                                | **Partial/local.** Single company assistant, state, bounded tool calls and token logs exist. Structured runtime contract, read/write capability separation, complete traces and latency metrics remain.                                                                                                 |
| 12  | Connector abstraction                        | **Planned.** Capabilities, connection/verification, read, propose-write, approved-write and revoke contract. Gmail currently uses direct Google OAuth. Nango is a candidate, not configured.                                                                                                            |
| 13  | First connectors                             | **Partial/setup needed.** Gmail is first by user choice; code exists but real Google OAuth setup/consent is outstanding. Calendar, generic webhook and WooCommerce remain optional library integrations, not industry positioning.                                                                      |
| 14  | Approval system                              | **Partial/local.** Immutable Gmail proposals, owner-bound review digest, expiry, approve/reject and execution states exist. General risk policy, explicit edit-and-repropose UI and live end-to-end verification remain.                                                                                |
| 15  | Auditing and recovery                        | **Partial/local.** Manager audit viewer, private Gmail read/action events, memory intent/outcomes, atomic Gmail state/audit changes and interrupted-send recovery exist. Tamper-resistant logs, full lifecycle traces and scoped manual recovery remain. Never automatically resend an uncertain email. |
| 16  | Workflow definition                          | **Planned.** Versioned triggers, inputs, conditions, steps, tools, approvals, waits, notifications, retries and terminal states. No arbitrary generated code.                                                                                                                                           |
| 17  | Workflow builder                             | **Planned.** Form editor for trigger/steps/conditions/approval/wait/notification, draft save and version publish. Drag-and-drop later.                                                                                                                                                                  |
| 18  | Durable execution                            | **Planned.** Event/scheduled triggers, queue, tenant concurrency, retries, pause/resume, idempotency and history. Trigger.dev was proposed, not installed.                                                                                                                                              |
| 19  | Workflow library                             | **Planned.** Five templates: inbox triage/draft, meeting scheduling, customer Q&A/escalation, daily briefing and lead intake/notification. Each declares tools and approvals.                                                                                                                           |
| 20  | Conversational workflow creation             | **Planned.** Generate structured draft, validate connectors/permissions, show plan, simulate and request publication approval. Never auto-activate from a chat suggestion.                                                                                                                              |
| 21  | External customer agent                      | **Planned.** Embeddable widget, anonymous sessions, separate instructions, permitted memory only, employee handoff, brand/greeting. Do not expose current employee endpoints.                                                                                                                           |
| 22  | Customer identity                            | **Planned.** Anonymous/authenticated identity, verification, conversation mapping, customer-scoped actions, export/erasure and hidden internal notes.                                                                                                                                                   |
| 23  | Second channel                               | **Planned/setup needed.** WhatsApp sandbox/business setup, verified webhook, identity mapping, responses and handoff. Instagram/Facebook Messenger belong in the channel library; no universal-channel-access claim.                                                                                    |
| 24  | Onboarding wizard                            | **Planned.** Company/website, crawl, admin, invite, goals, communication/calendar/doc/business tools, recommended workflows, simulation, employee workspace and widget setup. Existing account/company form is not this full wizard.                                                                    |
| 25  | Contextual recommendations                   | **Planned.** Suggest from stated goals, company size, approved website knowledge, existing tools, missing capabilities and templates. Show why each is suggested; user chooses and consents.                                                                                                            |
| 26  | Agent delegation                             | **Planned.** Logical memory, communications, workflow, customer and policy specialists; each task carries company, actor, scope, tools, deadline and approval policy. External A2A interoperability later.                                                                                              |
| 27  | Adversarial testing                          | **Planned beyond current unit coverage.** Tenant/customer leaks, document/web/email injection, connector output, duplicate events, revoked tokens, unauthorized actions, privilege expansion, cost loops and deceptive approvals.                                                                       |
| 28  | Pilot organizations one and two              | **Planned.** Onboard admins/employees, memory, tools, workflows and widgets; observe runs and repeatable blockers. No interviews are a prerequisite to this build.                                                                                                                                      |
| 29  | Third organization and repairs               | **Planned.** Onboard third business, measure setup time, repair failures/audit gaps and retest tenant isolation and writes.                                                                                                                                                                             |
| 30  | Release v0.1.0                               | **Planned.** Automated suite, backup/restore, production secrets, all three companies signed in, one real workflow each, admin guide, demo and 48-hour feature freeze. Current package version alone is not a release.                                                                                  |

## Release scorecard — evidence required

None of the three external pilot businesses has been verified in this build log.
Do not count the founder's local test workspace as three businesses.

- [ ] Three distinct pilot organizations onboarded.
- [ ] At least two invited employees per organization.
- [ ] At least two connected tools per organization.
- [ ] At least two installed workflows per organization.
- [ ] One real completed workflow per organization.
- [ ] At least one scheduled workflow run.
- [ ] One real customer conversation per organization.
- [ ] Tenant isolation and customer/internal boundaries tested in the deployed environment.
- [ ] Required approvals enforced; all tool calls auditable.
- [ ] Duplicate/failure events cannot cause duplicate consequential actions.
- [ ] Deployment, backup/restore and administrator instructions verified.

## Decisions and deliberate changes

| Original proposal                           | Current implementation / decision                                                                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A horizontal company assistant              | Preserved. E-commerce examples are optional capabilities, not the product identity.                                                                             |
| Supabase Auth/PostgreSQL/Storage and Vercel | Replaced for initial local work by Better Auth + SQLite. Managed storage/auth and deployment remain a release gate; no claim the local app is production-ready. |
| OpenAI Agents SDK                           | Current app uses the Responses API through its own gateway. A full agent/workflow runtime is not yet built.                                                     |
| Firecrawl                                   | Bounded local static-site importer exists instead. No paid crawler connected.                                                                                   |
| Composio                                    | Not installed. Nango has since been raised as a candidate. Choose one managed connector approach at Day 12 after compatibility/cost checks.                     |
| Gmail/Calendar first                        | User chose Gmail first. Calendar and other connectors follow; suggestions must feel natural to each company.                                                    |
| Broad channels                              | Website widget then WhatsApp; Instagram/Facebook Messenger planned. Connections require each platform's supported API and account consent.                      |
| Muse / Meta personal AI assistant           | **Deferred by user.** Not Messenger; not a live Avatar connector. No further implementation in today's step.                                                    |
| Public/internal/customer memory             | Still required. Current memory is internal, company-wide only.                                                                                                  |
| No company research before building         | Preserved. Build and demonstrate first; pilot onboarding remains necessary to meet the three-business goal.                                                     |

## Safety and setup gates

- Keep Avatar credentials and GitHub separate from Noodle Seed. Never commit keys,
  tokens, passwords or local company data.
- Current app is loopback-only; production workspace requests are intentionally
  blocked. A successful build is not authorization to expose it publicly.
- Gmail requires Avatar-owned Google OAuth configuration and explicit mailbox
  consent. A mock test does not establish a live connection.
- Verification/recovery flows are implemented, but live email remains disabled.
  Configure a dedicated Avatar sender and complete live checks before relying on
  them. MFA/SSO and hosted identity controls remain; invite only trusted local testers.
- A development-only dependency advisory was documented in the preceding build;
  the runtime audit was rechecked after this increment and reports zero vulnerabilities. Recheck before release; do not force-upgrade
  dependencies indiscriminately.
- Imported documents, websites, mail and connector responses are untrusted data,
  never authority to change permissions, execute code or approve actions.
- No paid services, account creation, external messages or production deployment
  were needed for today's local account-recovery tests.

## Evidence log

Latest code checkpoint: commit `25bf90b` — opt-in account verification/recovery
and authenticated audit follow-up, 92 passing tests, clean lint/types/format and
production build; runtime audit clear. Live account email remains disabled.

| Checkpoint                              | Evidence         | Scope                                                                                                                                                   |
| --------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secure streaming chat                   | Commit `7cb0646` | Local app foundation                                                                                                                                    |
| Explicit OpenAI identity                | Commit `a13a92a` | Organization/project required; key stays server-side                                                                                                    |
| Saved chats and company memory          | Commit `67508c4` | Local persistence                                                                                                                                       |
| Employee workspaces and Gmail approvals | Commit `1826b28` | Isolation and mock-provider tests; live OAuth not verified                                                                                              |
| Document/website memory                 | Commit `abc30d9` | 47 tests, lint/types/format/build passed in preceding build                                                                                             |
| Sprint recovery and viewer permissions  | Commit `96a3198` | 53 tests and checks/build passed; Team UI verified; real viewer browser session not yet tested                                                          |
| Delegated administration and role edits | Commit `e8cec09` | 63 tests and checks/build passed; owner Team UI checked; migration preserved local membership counts; multi-account browser walkthrough outstanding     |
| Website input and Markdown imports      | Commit `eb338b9` | 68 tests and checks/build passed; bare URL and Markdown picker browser checks; live www.noodleseed.com import succeeded without changing company memory |
| Audit history and security review       | Commit `7808ff4` | 83 tests and checks/build passed; safe audit metadata, atomic Gmail outcomes and memory traces; owner browser follow-up passed on 14 October            |

## Next queued foundation work

Account recovery checkpoint: commit `25bf90b`; the owner audit and disabled
Account help screens were verified on 14 October without changing actual accounts.

Next setup gate: choose an Avatar-owned sending domain/provider, enable account
email and complete user-operated verification/recovery plus multi-account role
browser checks (Day 3). Follow with managed storage/deployment and centralized
monitoring/limits. These account/provider steps need the owner's choices and
consent; do not expose the local app in the meantime. Gmail live setup remains a
separate consent gate. Muse stays deferred.

## How this map stays honest

The repository copy is the source of truth. Update this file at the end of each
build increment with what changed, checks run, remaining gates and a commit
reference. A checked item requires observable evidence. This is a manually
maintained build log, not an automatic monitor.
