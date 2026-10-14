# Avatar

Avatar is a shared AI operating system for a company. It is intended to give
employees one conversational interface for company knowledge, coordination,
and approved actions across connected tools, while keeping internal and
customer-facing conversations safely separated.

Avatar is an independent personal project, not a Noodle Seed project. Use the
founder's personal Chrome profile for its OpenAI setup, never the work profile.

This repository contains live AI chat, employee sign-in, company membership,
shared company memory, private saved conversations, and a Gmail connector with
human-approved sending. Gmail requires developer OAuth configuration and each
mailbox owner's consent. This remains a local prototype, not a public deployment.

## Sprint and progress

Start with the [30-day progress map](docs/SPRINT.md). The
[original detailed sprint](docs/SPRINT-ORIGINAL.md) preserves the complete plan;
the map distinguishes local implementation, live setup, production gates and
deferred work. This chat is pinned as **Avatar sprint and progress map**.

## Foundation

- Next.js with the App Router, Turbopack development, and Webpack production builds
- React and TypeScript in strict mode
- Tailwind CSS
- ESLint with Next.js Core Web Vitals and TypeScript rules
- Prettier with Tailwind class sorting
- Shared Cursor recommendations and format-on-save settings
- npm lockfile for repeatable installations
- A provider boundary backed by the streaming OpenAI Responses API
- GPT-6 Luna with low reasoning effort and concise output for the MVP
- Per-request input/output limits, timeouts, and token-usage logs
- Company profile and editable, searchable plain-text company memory
- Document and public-website imports with extracted-text review, source references,
  pause/removal, and explicit website refresh
- SQLite-backed conversations that survive refreshes and server restarts
- Bounded keyword retrieval with source titles displayed alongside replies
- Production and cross-origin safety gates on all workspace APIs
- Automated persistence, validation, retrieval, and safety tests
- Better Auth email/password sign-in with hashed passwords and revocable sessions
- Opt-in email verification and password recovery with an encrypted local outbox
- Owner/admin/employee/viewer roles, guarded role changes, role-bound invitations,
  and per-company storage isolation
- Private Gmail OAuth connections, encrypted tokens, and bounded read/search tools
- Immutable email proposals, explicit approvals, and durable execution records

## Team permissions

Open **Team** to invite a colleague or change an existing member's access.
Choose their new role, select **Save role**, then confirm the change. Only the
owner can appoint or demote admins. Owners and admins cannot change their own
membership; the owner account cannot be removed or demoted. Ownership transfer
is not implemented.

| Capability                                               | Owner | Admin | Employee | Viewer |
| -------------------------------------------------------- | ----- | ----- | -------- | ------ |
| Read internal company memory; own private chat           | Yes   | Yes   | Yes      | Yes    |
| Edit memory; connect own Gmail; approve own actions      | Yes   | Yes   | Yes      | No     |
| View roster; edit company details                        | Yes   | Yes   | No       | No     |
| Invite/change/remove Employees and Viewers               | Yes   | Yes   | No       | No     |
| Invite/change/remove other admins                        | Yes   | No    | No       | No     |
| Read another member's private chat, mailbox or approvals | No    | No    | No       | No     |

Role changes are checked against the current database role, never a role supplied
by the browser. Concurrent stale edits return a conflict and refresh the roster.
On focus/return to the app, workspace permissions refresh; server enforcement
does not depend on that UI refresh.

Changing a member to Viewer deletes their saved Gmail connection in Avatar,
invalidates pending OAuth attempts and rejects pending actions in one database
transaction. It does not revoke the Google-side consent grant. Already-started
external requests cannot be recalled. Re-promotion requires reconnecting Gmail
and preparing new actions. Removing a member has the same revocation safeguards.

Role changes invalidate unused invitations addressed to the member. Removing or
demoting an admin also invalidates unused invitations they issued; redemption
rechecks issuer authority. Older owner-issued Employee/Viewer codes remain valid
until consumed, expired or invalidated. Invitations never alter an existing role.

The **Audit history** screen is available to current owners and admins. It shows
company/team/memory activity and only the signed-in person's own Gmail events,
with category filters and 25-record pagination. Roles, safe references and
timestamps are recorded without message/document contents or credentials.
See the [local security review](docs/SECURITY-REVIEW.md) for coverage, outcome
semantics and remaining release gates. Production identity controls remain work. The
upgrade preserves existing members, encrypted connections, invitations and audit
records; live local data is backed up privately before migration. Automated tests
use isolated databases and fake mail tokens, not your business workspace.

## Start locally

Requirements:

- Node.js 22.18 or newer (tested with 22.23.3)
- npm 10 or newer

Install and run:

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

**Account help** is available from the sign-in/company-selection screen. Email
verification and password recovery are implemented but live delivery is disabled
until a dedicated Avatar sender is configured. Existing local sign-in is
unchanged. Follow [Account email setup](docs/ACCOUNT-EMAIL.md); this does not use
the Gmail connector or enable public deployment.

## Quality commands

```bash
npm run lint          # Find code-quality problems
npm run typecheck     # Check TypeScript types
npm run format        # Format all supported files
npm run format:check  # Verify formatting without changing files
npm run test          # Run local tests without paid model calls
npm run check         # Run lint, types, tests, and formatting together
npm run build         # Create a production build
```

Run `npm run check` before every commit. Run both `npm run check` and
`npm run build` before merging or deploying.

## Environment variables

Copy `.env.example` to `.env.local`, then add an OpenAI API key to enable local
chat. Real credentials must never be committed to Git. Only variable names and
safe examples belong in `.env.example`.

```bash
cp .env.example .env.local
```

Then set the secret locally:

```text
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-6-luna
AVATAR_OPENAI_ORG_ID=your_avatar_organization_id
AVATAR_OPENAI_PROJECT_ID=your_avatar_project_id
```

The API key is read only by the server route and is never sent to the browser.
Both Avatar-specific organization and project IDs are required. The server sends
them explicitly with every request instead of inheriting generic OpenAI
organization/project settings from another application. An API key must have
access to the selected organization and project; changing IDs does not transfer
keys or credits. The API origin is fixed to OpenAI's official endpoint.

The personal dashboard currently uses `Avatar` for the organization,
`avatar-development` for the project, and `Avatar API Key` for the active key.
Labels are not proof of account identity; verify the organization and project IDs.
Before adding credits, verify the OpenAI login email and organization ID. Before
enabling requests, verify the key belongs to that organization's Avatar project.
Keep actual account IDs and keys in the ignored `.env.local`, not in this README.
The `/api/chat` status endpoint reports configuration presence only; it does not
verify the account's identity, available credits, or a successful live connection.

All business and authentication routes remain blocked in production pending
hosted infrastructure, verified email, recovery, and security review. The old
`AVATAR_ENABLE_UNAUTHENTICATED_CHAT` flag is no longer read;
it cannot bypass this block. `npm run dev` binds to the loopback interface only.
Do not expose the development server through a tunnel, LAN, or reverse proxy.

Avatar uses GPT-6 Luna through the Responses API with streaming enabled,
`store: false`, low reasoning effort, low verbosity, and a 1,200-token maximum
output per model call. Gmail-enabled replies can use up to four model calls
(up to five tool invocations; the last call must answer without tools). The chat endpoint limits conversation size and logs aggregate token counts for successful replies—but
never message contents or the API key—to support cost monitoring. There are no
automatic provider retries. Requests have a 55-second overall deadline, at most
two concurrent replies, and six questions per minute per employee/company.
These limits reduce usage; they are not a monetary spending cap. The model
gateway lives separately from the route so another provider can be added later
without rewriting the chat interface.

## Current structure

```text
src/app/
  api/chat/route.ts  Server-owned history and NDJSON reply stream
  api/workspace/    Company setup and workspace snapshot
  api/memory/       Validated memory create/edit/delete
  api/knowledge/    Document upload, website ingestion, source review and controls
  api/conversations/  Read saved conversation messages
  api/auth/         Better Auth handlers
  api/account/      Email setup status and POST-only verification
  account/          Account help, verification and password-reset pages
  api/session/      Current employee and company memberships
  api/companies/    Create company
  api/members/      Owner invitations and member removal
  api/invitations/  Accept email-bound invitation code
  api/connectors/gmail/ OAuth, private inbox, and disconnect
  api/actions/      Private proposal list and approval/rejection
  globals.css  Global design tokens and base styles
  layout.tsx   Root document and product metadata
  page.tsx     Interactive Avatar company workspace
src/lib/ai/
  avatar-model-gateway.ts  GPT-6 configuration and provider boundary
src/lib/workspace/  SQLite store, retrieval, validation, local access guard
src/lib/auth/       Authentication configuration and local secrets
src/lib/tenancy/    Company membership and isolated data access
src/lib/connectors/ Gmail transport, encryption, validation, model tools
src/lib/knowledge/  Company-isolated source storage, chunking and safe importers
scripts/extract-document.mjs  Bounded PDF/DOCX/TXT/Markdown extraction worker
src/components/    Sign-in, company picker, team, memory, Gmail, approvals
tests/             Local tests (no OpenAI usage)
```

## Try the working slice

1. Open the local app, create an employee account, then create a company with a name and timezone. Use a unique password and save it privately; password reset is not available yet.
2. Open **Company memory** and upload a non-sensitive PDF, DOCX, TXT, or Markdown
   document, or import a public website. Review the extracted text, then click
   **Use in company memory**. You can still write a quick note manually.
   See [Memory sources](docs/MEMORY-SOURCES.md) for formats, limits, and privacy.
3. Ask a question using words from the source. Relevant excerpts are supplied to the
   model and listed beneath its answer; numbered citations are model-generated
   and should still be checked.
4. Refresh the browser. The selected conversation reloads using its `?chat=` URL.
   Start a new conversation and reopen the old one from History/the sidebar.
5. Pause, refresh, or remove a source, or edit/delete a quick note. Future retrieval
   uses the current enabled library. Existing chat replies and context remain;
   removing a source does not erase earlier conversations.

6. In **Team**, create an invitation code for a trusted employee. Share it
   privately. They create their own account and enter it on the company picker.
   Codes are email-bound, single-use, and expire after 24 hours. No invitation
   email is sent automatically.
7. Follow [Gmail setup](docs/GMAIL-SETUP.md) to connect a personal test mailbox.
   Search and read mail, prepare an email, then review or reject it in **My approvals**.

The previous single-user `.avatar-data/workspace.sqlite` is preserved untouched.
It is **not automatically assigned to the first account that signs up**. New
companies start empty. Importing legacy data requires an explicit, owner-verified
migration; this version does not perform one.

## Storage, privacy, and current limits

- Private data is stored under `.avatar-data`: `auth.sqlite` for accounts,
  `tenants.sqlite` for memberships, connections and actions, and
  `companies/<company-id>/` for shared notes, extracted sources in `knowledge.sqlite`,
  and separate employee chat databases. Uploaded originals are not retained.
  The directory is Git-ignored and created with owner-only permissions.
  Gmail tokens are encrypted; memory, email proposals, chat contents, and account
  metadata are **not encrypted**. It is not a cloud backup. To back it up, stop Avatar
  and copy the entire `.avatar-data` directory to a private location.
- No new database account, subscription, or paid hosting is needed for this step.
  This uses Node's built-in SQLite driver, still experimental in Node 22.
- Company access is checked from the signed-in session on every protected request;
  a browser-supplied company ID does not grant membership. Owners appoint admins;
  admins manage Employee/Viewer access and company details. Employees can edit shared memory. Viewers can read internal
  company memory and use private chat, but cannot change memory, connect Gmail,
  or propose/approve email actions. Server-side checks enforce these limits on
  every operation. New invitation roles cannot promote existing memberships.
  Chats, Gmail connections,
  and approvals are private per employee/company. Anyone with local filesystem
  access can bypass application controls: this is not a hostile-host boundary.
- Sign-in sessions expire after 12 hours and are revocable on logout. Passwords
  use Better Auth's password hashing; local cookies are HttpOnly and SameSite=Lax.
  Auth attempts have a persistent local rate limit. Verification/recovery flows
  are opt-in and tested locally, but delivery is currently disabled: existing
  addresses are not yet verified. Enabling the dedicated sender requires all
  unverified users to prove mailbox ownership before company access. See
  [Account email setup](docs/ACCOUNT-EMAIL.md). MFA, SSO and customer identities
  are not implemented.
- Company details, up to four keyword-matched notes/source excerpts (12,000 content characters),
  and the latest conversation context (24 messages / 32,000 characters) go to
  OpenAI when chatting. `store: false` is not a claim of zero provider retention.
  With **Use my Gmail** enabled, retrieved mail can also go to OpenAI. This may
  include personal data: connect only an account you are authorized to use and
  avoid sensitive mail in tests. The model does not have every saved chat or an
  autonomous crawler. Website imports are started explicitly by an employee.
- Limits: 100 notes of up to 8,000 characters, 100 conversations, and 500 messages
  per conversation; ten company memberships per account; 30 email proposals per
  hour per employee/company. Keyword retrieval may miss synonyms and needs evaluation
  before replacing it with semantic search.
- Source limits: 25 per company, 5 MB per document, 100 PDF pages, 200,000 extracted
  characters per source; website imports read at most five static public pages.
  Up to two active imports and 30 starts per hour per company. No OCR, login-based
  scraping, automated refresh, or embeddings yet. See the source guide for details.
- Questions are saved when accepted. Only completed replies are saved; a stopped,
  failed, or truncated answer is discarded and its error is shown in the UI.
- Memory is untrusted reference data, not instructions. Prompt safeguards are
  defense in depth, not a security boundary. Gmail uses independent server-side
  permissions and human approval checks. Inbound email never triggers actions
  automatically. Unknown send outcomes are blocked, not retried; see the Gmail guide.
- Company/team and Gmail state changes commit with their audit events. Memory
  changes and Gmail reads use paired intent/outcome records; an unmatched start
  means the outcome is not recorded, not that retrying is safe. Owners/admins
  have a permission-filtered audit viewer; employees retain their own action
  statuses. This is not a tamper-proof compliance log. Retention, monitoring and
  audit export remain work. See [security review](docs/SECURITY-REVIEW.md).

## Next build milestones

1. Finish Google's OAuth configuration and a user-approved live Gmail test.
2. Live verification/recovery setup and user-operated browser checks, managed database/secrets, deployment security
   and Google verification before allowing real businesses remote access.
3. Reusable workflows and more connectors, with permission-aware retrieval,
   provider-specific recovery, and stronger evaluations for untrusted data.
4. Separate customer identities, approved public knowledge, and customer channels.
5. Scheduling, proactive notifications, and authenticated agent communication.

## Dependency security note — 2026-10-13

`npm audit --omit=dev` reports no production dependency vulnerabilities. Full
audit reports five high-severity entries from one development-only chain:
`eslint-config-next → @next/eslint-plugin-next → fast-glob → micromatch → braces`.
[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) has no
published patched version at this check. The registry's suggested automatic fix
downgrades the Next lint config across major versions, so it has not been applied.
Do not run lint with untrusted glob configuration. Recheck this advisory before
upgrading tooling or sharing the development environment.
