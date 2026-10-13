# Avatar

Avatar is a shared AI operating system for a company. It is intended to give
employees one conversational interface for company knowledge, coordination,
and approved actions across connected tools, while keeping internal and
customer-facing conversations safely separated.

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
- A validated, streaming, server-side OpenAI Responses API gateway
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

The API key is read only by the server route and is never sent to the browser.
Production chat stays disabled until authentication is implemented unless
`AVATAR_ENABLE_UNAUTHENTICATED_CHAT` is deliberately set to `true`.

## Current structure

```text
src/app/
  api/chat/route.ts  Validated, streamed model gateway
  globals.css  Global design tokens and base styles
  layout.tsx   Root document and product metadata
  page.tsx     Interactive Avatar company workspace
```

The architecture will grow in vertical slices. Authentication, company
tenancy, memory, connectors, workflows, approval gates, and customer channels
will be introduced only when their first working feature is built.
