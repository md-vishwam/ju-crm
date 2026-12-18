# ju-crm

Customer CRM for Journeys Unlimited. Staff only.

It is a separate app from ju-tap (the B2B quote builder): its own repo, its own database and its own sign-ins.

- Live address: crm.journeysunlimited.au (not live yet)
- Stack: Next.js 16 (App Router), TypeScript, Tailwind v4, MongoDB, zod, vitest
- Deploys: pushing `main` deploys on Vercel

The build plan is in `SPEC.md`.

## Running it on your computer

1. Put the database sign-in in a file called `crm.env.local` in this folder. Copy `.env.example` for the names. This file is never committed.
2. `npm install`
3. `npm run db:setup` once, to create the indexes and the first sign-ins.
4. `npm run dev`
