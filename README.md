# Avatar

Avatar is a shared AI operating system for a company. It is intended to give
employees one conversational interface for company knowledge, coordination,
and approved actions across connected tools, while keeping internal and
customer-facing conversations safely separated.

Avatar is an independent personal project, not a Noodle Seed project. Use the
founder's personal Chrome profile for its OpenAI setup, never the work profile.

This repository contains the application foundation, live AI chat, company setup,
saved conversations, and a local company-memory library. It does not yet contain
employee authentication, multi-company isolation, connectors, or agent actions.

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
- SQLite-backed conversations that survive refreshes and server restarts
- Bounded keyword retrieval with source titles displayed alongside replies
- Production and cross-origin safety gates on all workspace APIs
- Automated persistence, validation, retrieval, and safety tests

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

All workspace and chat routes are blocked in production until authentication is
implemented. The old `AVATAR_ENABLE_UNAUTHENTICATED_CHAT` flag is no longer read;
it cannot bypass this block. `npm run dev` binds to the loopback interface only.
Do not expose the development server through a tunnel, LAN, or reverse proxy.

Avatar uses GPT-6 Luna through the Responses API with streaming enabled,
`store: false`, low reasoning effort, low verbosity, and a 1,200-token maximum
response. The chat endpoint limits conversation size and logs token counts—but
never message contents or the API key—to support cost monitoring. There are no
automatic provider retries. Requests have a 55-second overall deadline, at most
two concurrent replies, and six questions per minute in this local workspace.
These limits reduce usage; they are not a monetary spending cap. The model
gateway lives separately from the route so another provider can be added later
without rewriting the chat interface.

## Current structure

```text
src/app/
  api/chat/route.ts  Server-owned history and NDJSON reply stream
  api/workspace/    Company setup and workspace snapshot
  api/memory/       Validated memory create/edit/delete
  api/conversations/  Read saved conversation messages
  globals.css  Global design tokens and base styles
  layout.tsx   Root document and product metadata
  page.tsx     Interactive Avatar company workspace
src/lib/ai/
  avatar-model-gateway.ts  GPT-6 configuration and provider boundary
src/lib/workspace/  SQLite store, retrieval, validation, local access guard
src/components/    Company onboarding and memory editor
tests/             Local tests (no OpenAI usage)
```

## Try the working slice

1. Open the local app and create a workspace with a name and timezone.
2. Open **Company memory**, add a title and a short non-sensitive note, then save.
3. Ask a question using words from the note. Relevant notes are supplied to the
   model and listed beneath its answer; numbered citations are model-generated
   and should still be checked.
4. Refresh the browser. The selected conversation reloads using its `?chat=` URL.
   Start a new conversation and reopen the old one from History/the sidebar.
5. Edit or delete a note. Future retrieval uses the latest library. Existing chat
   replies are historical and are not rewritten or erased by deleting a note.

The initial manual QA workspace and check-in note are explicitly labeled demo
data. They are saved only on the local machine, not seeded for other users.

## Storage, privacy, and current limits

- Private data is stored in `.avatar-data/workspace.sqlite` and SQLite journal
  files. The directory is Git-ignored and created with owner-only permissions.
  It is **not encrypted** and is not a cloud backup. To back it up, stop Avatar
  and copy the entire `.avatar-data` directory to a private location.
- No new database account, subscription, or paid hosting is needed for this step.
  This uses Node's built-in SQLite driver, still experimental in Node 22.
- This is **one local workspace**, not employee authentication or multi-tenant
  isolation. There is no customer-facing route and all notes are internal.
- Company details, up to four keyword-matched notes (12,000 content characters),
  and the latest conversation context (24 messages / 32,000 characters) go to
  OpenAI when chatting. `store: false` is not a claim of zero provider retention.
  The model does not have every saved chat, a crawler, or connected company tools.
- Limits: 100 notes of up to 8,000 characters, 100 conversations, and 500 messages
  per conversation. Keyword retrieval may miss synonyms and needs evaluation
  before replacing it with semantic search.
- Questions are saved when accepted. Only completed replies are saved; a stopped,
  failed, or truncated answer is discarded and its error is shown in the UI.
- Memory is untrusted reference data, not instructions. Prompt safeguards are
  defense in depth, not a security boundary. Tool execution must add server-side
  permissions and approval checks independently.

## Next build milestones

1. Employee sign-in, company membership, and a hosted database with tested tenant
   isolation; remove the local-only restriction only once those checks exist.
2. First OAuth connector with least-privilege scopes and read-only retrieval.
3. An approval-backed action with a durable execution log, retries, and error
   recovery; then expand into reusable workflows and a connector library.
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
