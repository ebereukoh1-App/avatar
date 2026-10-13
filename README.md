# Avatar

Avatar is a shared AI operating system for a company. It is intended to give
employees one conversational interface for company knowledge, coordination,
and approved actions across connected tools, while keeping internal and
customer-facing conversations safely separated.

This repository currently contains the Day 1 application foundation and the
first product shell. It does not yet contain production authentication,
connectors, persistent memory, or agent actions.

## Foundation

- Next.js with the App Router, Turbopack development, and Webpack production builds
- React and TypeScript in strict mode
- Tailwind CSS
- ESLint with Next.js Core Web Vitals and TypeScript rules
- Prettier with Tailwind class sorting
- Shared Cursor recommendations and format-on-save settings
- npm lockfile for repeatable installations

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

Copy `.env.example` to `.env.local` when the project begins using external
services. Real credentials must never be committed to Git. Only variable names
and safe examples belong in `.env.example`.

## Current structure

```text
src/app/
  globals.css  Global design tokens and base styles
  layout.tsx   Root document and product metadata
  page.tsx     Avatar's initial company workspace shell
```

The architecture will grow in vertical slices. Authentication, company
tenancy, memory, connectors, workflows, approval gates, and customer channels
will be introduced only when their first working feature is built.
