# ju-crm

Customer CRM for Journeys Unlimited. Staff only.

It is a separate app from ju-tap (the B2B quote builder): its own repo, its own database and its own
sign-ins. The build plan is in `SPEC.md`.

- Live address: customers.journeysunlimited.au (not live yet)
- Stack: Next.js 16 (App Router), TypeScript, Tailwind v4, MongoDB, zod, vitest
- Deploys: pushing `main` deploys on Vercel

How screens look and work: see `DESIGN.md`.

## Run it on your computer

1. Put the settings in a file called `crm.env.local` (or `.env`) in this folder. `.env.example` lists
   the names. It needs at least `MONGODB_URI` and `SESSION_SECRET`. These files are never committed.
2. `npm install`
3. `npm run db:setup -- --links` once. It makes the indexes and the settings record, adds the people
   named in `SEED_STAFF`, and prints a one-time link for each to choose a password.
4. `npm run dev`, then open http://localhost:3000

With no `RESEND_API_KEY` nothing is emailed: each email is kept in the database's outbox, and the
sign-in code is printed in the terminal where `npm run dev` is running.

## Checks

```bash
npm test            # unit tests
npm run typecheck
npm run lint
npm run build
```

### Sign-in and admin screens against the real database

`scripts/flow-test.mjs` signs in, adds people, customers and inquiries, moves stages, sets
follow-ups, changes passwords, saves settings and runs the backup and restore scripts, against the
database in `crm.env.local`. It uses `@example.invalid` addresses and phone numbers reserved for
tests, and removes everything it made in its last phase.

```bash
npm run build && FILES_ON_DISK=1 npx next start -p 3100     # one terminal
npm run test:flow -- all                    # another terminal (about 25 minutes)
npm run test:flow -- z                      # the clean-up alone, if a run was cut short
```

Phase `y` (what happens when the email service refuses) is not part of `all`. It needs the app and
the test both started with a made-up email key, so nothing real is ever sent:

```bash
RESEND_API_KEY=re_made_up EMAIL_FROM=test@example.invalid FILES_ON_DISK=1 npx next start -p 3100
RESEND_API_KEY=re_made_up npm run test:flow -- y
```

### In a real browser

`scripts/browser-check.mjs` drives the built app in Chromium with JavaScript on, at phone size and
then on a desktop. It checks what the flow test can't see: fields that appear when you choose
something (the "Add an itinerary or quote" form), forms that keep what you typed when they are refused
(that form, and editing a trip), what the browser itself stops (cancelling a trip with money without saying what
happened to it), undoing a trip started by mistake, that every page fits a phone, and that the
browser's console stays clean. It refuses to run against a database with real people in it, and
what it makes is removed by the flow test's clean-up.

```bash
npx playwright-core install chromium                         # once on a computer
npm run build && FILES_ON_DISK=1 npx next start -p 3100       # one terminal, with MONGODB_DB=jucrm_dev
npm run test:flow -- z && npm run test:flow -- a              # another: start clean, make the test admin
npm run browser-check
npm run test:flow -- z                                        # the clean-up
```

Its screenshots go to `.data/shots` (never committed). Look at them before calling a screen done.

## What is built so far

| Area | State |
|---|---|
| Sign-in | Done: email and password, then a 6-digit code by email at every sign-in. Signed session cookie, checked against the person's record on every request. |
| People (`/admin/people`) | Done: an admin adds a person, who chooses a password from an emailed link. Send the invitation again, change role, remove access or give it back. Nobody can sign up. |
| Passwords | Done: forgot and reset by emailed link, change password (`/account`). A new password signs the person out everywhere else. |
| Rate limits | Done: sign-in, sign-in codes, password reset and change. Kept in MongoDB, so they hold across servers. |
| Emails (Resend) | Done: invitation, password reset, sign-in code. Every email is logged in the database's outbox (there is no screen for it, by choice). |
| Problem alerts | Done: an email when an email doesn't go out, a page or action fails on the server, or the nightly check fails. At most one per problem every 6 hours and 12 a day, live site only. Recipients under `/admin/settings`. |
| Nightly backup (`/admin/backups`) | Done: Vercel Cron (`vercel.json`, about 3am Sydney) calls `/api/cron/nightly` with `CRON_SECRET`. Saves every collection except rate limits and tokens to the private Cloudflare R2 bucket (`backups/`), kept 35 days: each run removes older ones. Back up now and download from the screen. |
| Private files (`src/lib/files.ts`, `src/lib/file-types.ts`) | Done: files go to a private Cloudflare R2 bucket (`src/lib/r2.ts`; settings `R2_BUCKET_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), or to `.data/files` on a computer with no bucket set. Nothing has a public address. The type is judged from the file's first bytes. `/api/health` says where files go (`fileStorage`). |
| Customers (`/customers`) | Done: made with their first inquiry or their first trip; search by name, phone or email; details; travellers with first and last names and ages; their inquiries and their trips, as two lists. |
| Inquiries (`/inquiries`) | Done: one form for the inquiry and its customer, with a warning when the phone or email is already on file; list with search and stage filters; stages including Lost with a reason; next follow-up day; notes and a history of every change. The website form is not built yet. |
| Trips (`/trips`) | Done: a trip starts when an inquiry is won (the "Won: start the trip" button on an inquiry; raising the invoice will do it in stage 2), or is added directly with "+ Add a past or booked trip". Each has a number (JU-2026-001), dates, travellers, supplier and reference, trip money in any currency with its AUD value, documents, tasks, notes, history and the person looking after it. Its status follows its dates (In progress, In transit, Travelled; `src/lib/trip-rules.ts`); Cancelled is recorded by hand, asks what happened to the money, and can be undone. A trip started from an inquiry by mistake can be undone while it has no money and no documents. Starting, adding, cancelling and undoing a trip are each saved all together or not at all (`allOrNothing` in `src/lib/db.ts`). Inquiries are New, Open (each with its status), Won or Lost. `npm run db:to-trips` is the one-off that turned old Approved and Travelled inquiries into trips. |
| Analytics (`/analytics`, admins) | Done: revenue, supplier cost, commission and profit from trips, by financial year or all time, with two monthly charts and tables by who the customer paid, supplier and destination. |
| Follow-ups (`/`) | Done: overdue, due today, waiting on supplier, waiting on customer, our move with no follow-up day, coming up. |
| Rounds (on each inquiry) | Done: supplier requests (asked, answered with their file, cancelled) and versions for the customer (the Journeys Unlimited file, sent, accepted or changes asked). One form, "Add an itinerary or quote", adds either kind, one file each time: a supplier's itinerary or quote (kept under Suppliers with their reference, never shown to the customer) or ours (a version, made from a supplier's file or our own work), which can be sent in the same save by email, WhatsApp or by copying its link. Each step is in the history and moves the stage; whose move it is follows what is recorded (`src/lib/rounds.ts`, `src/lib/round-rules.ts`). |
| Prices on a quote | Done: a quote's currency, markup (from Settings, changeable per quote) and options priced per person, with the supplier's amount, exchange rate and margin for staff (`src/lib/quote-rules.ts`, the prices page under an inquiry's version). Fixed once the quote is sent. |
| Packages (`/packages`) | Done: the library of ready-made itineraries, with no prices. Typed day by day, one file (PDF, Word or picture, up to 4 MB), or both. Files are private: they are only served to someone signed in. "No longer offered" hides a package from pick lists. |
| Packages sent | Done: on an inquiry, tick the packages that were sent. It goes in the history, and a New inquiry moves to Packages sent. Pathik sends the package file himself. |
| Suppliers (`/suppliers`) | Done: name, country, places covered, contact, phone, email, the currency they quote in, notes. "No longer used" hides a supplier from pick lists. |
| The customer link (`/c/…`) | Done: every sent version has a private link, with no login, that shows the Journeys Unlimited file and a quote's prices (never the supplier's figures). The customer accepts or asks for changes there; staff are emailed. "Email it" sends the link from the CRM once email is set up. The link is worked out from `SESSION_SECRET` and is not stored (`src/lib/customer-link.ts`, `src/lib/link-token.ts`, `src/lib/link-rules.ts`). Changing `SESSION_SECRET` ends every link already sent. |
| Team | Done: one person looks after each inquiry (whoever adds it), handing over one inquiry or a whole customer with a note, tasks for anyone (on an inquiry, a customer or on their own), notes addressed to one person until they press Seen. Follow-ups shows your own work with a switch to everyone's. No emails (`src/lib/team.ts`, `src/lib/team-rules.ts`). |
| The website form (`/plan-a-trip`) | Done: a public form that keeps each inquiry, due today, for the person chosen in Settings. Never changes a customer on file. Turned away for robots: a hidden box, a signed stamp (`SESSION_SECRET`), and limits per place and per hour (`src/lib/website-form.ts`). |

## Restore a backup

```bash
npm run db:restore -- --file ju-crm-2026-12-20.json.gz                              # shows what is in it
npm run db:restore -- --file ju-crm-2026-12-20.json.gz --into jucrm_restored --yes  # into a new database
npm run db:restore -- --file ju-crm-2026-12-20.json.gz --into jucrm --replace --yes # over the live one
```

`npm run db:backup` writes a backup file here, in the same format.

## Notes

- **Next.js 16.** Cache Components is on, so anything that reads the session or the database sits
  under a `<Suspense>` boundary (the root layout provides one). Read `AGENTS.md` before changing
  framework code.
- **Settings file.** Next.js only reads `.env` files by itself, so `next.config.ts` loads
  `crm.env.local` when it is there. The scripts load it through `scripts/env.ts`.
- **Copied from ju-tap, not shared.** Sign-in, sessions, email, alerts, backup, files and the look
  started as copies of ju-tap's code. A fix in one app does not reach the other by itself.
