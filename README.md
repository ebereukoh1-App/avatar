# Avatar

Avatar is a shared AI operating system for a company. It is intended to give
employees one conversational interface for company knowledge, coordination,
and approved actions across connected tools, while keeping internal and
customer-facing conversations safely separated.

Avatar is an independent personal project, not a Noodle Seed project. Use the
founder's personal Chrome profile for its OpenAI setup, never the work profile.

This repository contains the Day 1 application foundation and Avatar's first
working chat vertical slice. It does not yet contain production authentication,
connectors, persistent memory, or agent actions.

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
- Per-request input/output limits, timeouts, retry handling, and token-usage logs
- A production safety gate that blocks unauthenticated model usage by default

## Start locally

Requirements:

- Node.js 22 LTS or newer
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
npm run check         # Run lint, types, and formatting together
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

Use clear dashboard labels: `Avatar Personal` for the organization,
`avatar-development` for the project, and `Avatar Local Development` for the key.
These are the intended labels, not evidence that cloud setup has been completed.
Before adding credits, verify the OpenAI login email and organization ID. Before
enabling requests, verify the key belongs to that organization's Avatar project.
Keep actual account IDs and keys in the ignored `.env.local`, not in this README.
The `/api/chat` status endpoint reports configuration presence only; it does not
verify the account's identity, available credits, or a successful live connection.

Production chat stays disabled until authentication is implemented unless
`AVATAR_ENABLE_UNAUTHENTICATED_CHAT` is deliberately set to `true`.

Avatar uses GPT-6 Luna through the Responses API with streaming enabled,
`store: false`, low reasoning effort, low verbosity, and a 1,200-token maximum
response. The chat endpoint limits conversation size and logs token counts—but
never message contents or the API key—to support cost monitoring. The model
gateway lives separately from the route so another provider can be added later
without rewriting the chat interface.

## Current structure

```text
src/app/
  api/chat/route.ts  Validated, streamed model gateway
  globals.css  Global design tokens and base styles
  layout.tsx   Root document and product metadata
  page.tsx     Interactive Avatar company workspace
src/lib/ai/
  avatar-model-gateway.ts  GPT-6 configuration and provider boundary
```

The architecture will grow in vertical slices. Authentication, company
tenancy, memory, connectors, workflows, approval gates, and customer channels
will be introduced only when their first working feature is built.
