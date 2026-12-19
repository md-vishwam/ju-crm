# ju-crm: customer CRM for Journeys Unlimited (build spec)

Status: stage 1 in build. Agreed with Maulik on 18 Dec 2026. Last updated 19 Dec 2026.
Owner and builder: Maulik. Business owner: Pathik (Journeys Unlimited).
Users: Pathik and Maulik. Staff only, no outside sign-ups.

## 1. What this is

Journeys Unlimited (JU) sells trips to its own customers, mostly Indian Australians travelling to
India, South-East Asia and Sri Lanka, and in principle anywhere. Suppliers (partner agents abroad)
provide the itineraries and prices. JU quotes and bills the customer in AUD.

Today inquiries live in a notebook, quoting is slow and customers drop out. ju-crm tracks every
inquiry from first contact to an approved quote (stage 1), then through invoices, payments,
bookings and travel (stage 2).

It is a separate app from ju-tap, the B2B quote builder: its own repo, its own database and its own
sign-ins. It holds customers' personal data, so nothing is shared with ju-tap. Code is copied from
ju-tap, not shared.

## 2. Words

The same words as ju-tap wherever they fit.

| Word | Meaning |
|---|---|
| Inquiry | A customer asking about a trip. |
| Package | A ready-made itinerary in Pathik's library. No prices. |
| Itinerary | A customer's own version: a package copied to the inquiry and changed for them, or built from nothing. No prices yet. |
| Quote | The agreed itinerary with a price, sent to the customer. |
| Booking | An approved quote. (Pathik first called this a "package"; in both apps a package is the library item.) |
| Supplier | A partner agent or company that provides itineraries and prices. |

## 3. Pathik's flow

1. A customer inquires about a destination.
2. Pathik sends his own packages for that destination, without prices.
3. The customer accepts one as it is, asks for changes, or asks for something different. This is recorded on the inquiry.
4. Once the customer gives tentative dates, Pathik sends the inquiry to one or more suppliers.
5. Each supplier sends back an itinerary on its own template.
6. Pathik types it up in JU format and sends it to the customer.
7. The customer approves or asks for more changes. Steps 4 to 7 repeat until the itinerary is agreed.
8. Pathik sends the agreed itinerary to the supplier for a price.
9. The supplier quotes in its own currency.
10. Pathik turns that into a JU quote: adds his markup, converts to AUD, sends it to the customer.
11. The customer approves or rejects the quote.
12. After approval: invoices with custom payment terms, customer payments, supplier invoices and payments (bank transfers, several currencies), a booking for every quote line, progress updates to the customer, and changes logged during travel. (Stage 2.)

Shorter paths:

- The customer already knows what they want: skip step 2 and build an itinerary straight away.
- The customer joins a group departure that is already running: same price for everyone, little supplier work.
- One destination or one hotel: go almost straight to the quote.

## 4. Stages of the build

### Stage 1: inquiry to approved quote (building now)

Built so far: 1 (except the website form), 2 and 6, plus the supplier list. Next: 3 (itinerary rounds), then 4 and 5.

1. **Customers and inquiries.** Travellers with ages. Source (WhatsApp, website, phone, referral), trip type (family visit, wedding, pilgrimage, holiday), destinations (any), tentative dates, departure city, flights needed, budget, next follow-up date, activity log. A warning when the same phone or email inquires again. Inquiries come in by a quick add (for WhatsApp messages) and a form for the website.
2. **Packages.** Pathik's library by destination, no prices. Upload an existing file or type day by day.
3. **Itinerary rounds.** Each version sent to the customer, what they asked to change, and each supplier request (who, when sent, when back, their file). Pathik types the JU version, starting from a copy of the last one. Sent versions never change.
4. **Quote.** Supplier lines in the supplier's currency, the exchange rate Pathik enters, one markup on the whole quote, one AUD total for the customer.
5. **Sending.** A private link where the customer approves or asks for changes, a PDF, and email from operations@journeysunlimited.au.
6. **Follow-ups.** Due today, overdue, waiting on supplier, waiting on customer, with days waiting.

Inquiry stages: New → Packages sent → With supplier → With customer → Itinerary agreed → Quote requested → Quote sent → Approved, or Lost with a reason. A hotel-only or group inquiry can skip straight to the quote.

How customers, inquiries and follow-ups work (built 19 Dec 2026):

- **One form adds an inquiry and its customer together.** Name, a phone or an email, and where they want to go are all that is needed. If the phone or email is already on file, the form warns and offers to add the inquiry to that customer, or to add a new customer anyway (families share phones).
- **Phones are stored one way however they are typed.** `0412 345 678`, `+61 412 345 678` and `61412345678` are the same phone. Numbers with no country code that are not Australian are kept as typed.
- **Travellers sit on the customer** (name, relation, age and the day the age was given) and are picked per inquiry. Dates of birth and passports wait for stage 2.
- **Inquiry numbers** run INQ-1001, INQ-1002 and so on.
- **Any stage can be chosen by hand.** Lost needs a reason: too expensive, booked elsewhere, stopped replying, plans changed, we couldn't do it, other. A closed inquiry can be reopened. Packages, itineraries and quotes will move the stage by themselves once built.
- **Whose move it is** comes from the stage: New and Itinerary agreed are ours; With supplier and Quote requested wait on the supplier; Packages sent, With customer and Quote sent wait on the customer.
- **Follow-ups is the home page:** overdue, due today, waiting on supplier, waiting on customer, our move with no follow-up day, and coming up. Days are counted on the Sydney calendar.
- **Every inquiry keeps a history:** added, stage changes, follow-up days, notes and edits, each with who and when. Nothing in it is edited or removed.
- **Nothing is deleted from the screens.** An inquiry that is not going ahead is marked Lost. Removing a customer's data on request is done in the database for now.
- Both roles (admin and staff) can use these screens.

How packages and suppliers work (built 19 Dec 2026):

- **A package** has a name, the places, nights, a short summary and notes for staff. Its content is day-by-day text, one file (PDF, Word .docx or a picture, up to 4 MB), or both. No prices anywhere.
- **Files are private.** They sit in storage with no public address and are only served to someone signed in. The file's type is judged from its own bytes, not its name. Word files are always downloaded, never opened in the browser.
- **Packages for the same place come first** on an inquiry: a package matches when it shares a place name with the inquiry.
- **Packages sent:** on an inquiry Pathik ticks the packages he sent. Each is written in the history with the name it had then, and a New inquiry moves to Packages sent. Until the customer link is built (item 5) he sends the file himself.
- **A supplier** has a name, country, the places they cover, a contact person, phone, email, the currency they quote in (a three-letter code) and notes.
- **Nothing is deleted.** A package is marked "No longer offered" and a supplier "No longer used", which hides them from pick lists.
- **File uploads on the live site need its R2 bucket** (go-live list, item 3). Until then the package form says files can't be added there; typed packages work everywhere.
- The four admin screens sit behind one Admin link, so the header fits on a phone.

Decisions:

- Pathik types supplier itineraries and quotes into JU format himself. No AI conversion.
- The customer sees one total, not line prices.
- The JU layout for the customer link and PDF waits for Pathik's sample files. It is built last in stage 1.
- No customer logins.

### Stage 2: booking to travel

Invoices with payment terms (the CRM produces the invoice PDF; a link to accounting software is to be looked at then), customer payments, supplier invoices and payments with the real exchange rate, margin, a booking per quote line, customer updates, passport details (collected only at booking, shown to few people, deleted after travel), changes during travel.

### Stage 3

Group departures as their own thing: one itinerary, one price, many customers.

## 5. People and sign-in

- Pathik and Maulik, both admins. A "staff" role exists for later; it can't manage people, settings or backups.
- Nobody can sign up. An admin adds a person, who chooses a password from an emailed link.
- Every sign-in is a password, then a 6-digit code sent by email. There is no "trust this browser". A session lasts 7 days.
- `SIGNIN_CODE=off` turns the code off, only for when email is down and staff must get in.
- Changing a password, a role change or removing access signs the person out everywhere.

## 6. How it runs

- Next.js 16 (App Router), TypeScript, Tailwind v4, MongoDB driver, zod, vitest. Read `AGENTS.md` before framework work.
- Repo `md-vishwam/ju-crm`. Pushing `main` deploys on Vercel. Live address: crm.journeysunlimited.au.
- Database `jucrm` on its own MongoDB Atlas cluster (project and cluster separate from ju-tap's), in Sydney. Network access is open to all addresses, which Vercel needs, so the database password is the only lock.
- Work happens on a branch. `main` is the live site: merge only what has passed the tests.
- Email through Resend from operations@journeysunlimited.au. Every email is logged; ones that did not go out are kept in full under Admin › Emails.
- Problem alerts by email to maulik@journeysunlimited.au (Settings › Problem alerts).
- Files and backups live in a private Cloudflare R2 bucket (chosen 19 Dec 2026 over Vercel's storage: more free room, and the files and backups sit outside Vercel). Nothing in it has a public address. Nightly backup under `backups/`, kept 35 days. Two buckets, each with its own key: `ju-crm-dev` for Maulik's Mac and testing, and one for the live site.
- Screen text is plain, with no jargon.

## 7. Go-live list

Maulik asked (19 Dec 2026) for these to wait until every stage 1 feature is built. Do them then, in this order.

1. **A database user `ju-crm`** limited to reading and writing `jucrm`, with a long random password. Put it in Vercel's `MONGODB_URI`. Until then the live site and the Mac use `maulik_db_user`, an admin for the whole cluster.
2. **Vercel settings** (names in `.env.example`): `RESEND_API_KEY`, `EMAIL_FROM=operations@journeysunlimited.au`, `CRON_SECRET`, `ALERT_EMAIL`, `APP_URL`. `MONGODB_URI` and `SESSION_SECRET` are already there.
3. **The live site's R2 bucket:** a second bucket (not `ju-crm-dev`), location Oceania, with its own API token limited to that bucket (Object Read & Write). Put `R2_BUCKET_URL`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in Vercel. Check the bucket's Settings page shows it landed in Oceania; `/api/health` should then say `"fileStorage":"r2"`.
4. **The address** crm.journeysunlimited.au: add it to the Vercel project, then the CNAME in GoDaddy.
5. **The first people:** Pathik and Maulik as admins (`SEED_STAFF`, then `npm run db:seed`). Each chooses a password from an emailed link.
6. **Check on the live site:** sign in with a real emailed code, send a test alert, press "Back up now" and download it, confirm operations@ is a mailbox Pathik reads.
7. **Tidy:** remove `MONGODB_USERNAME` and `MONGODB_PASSWORD` from `crm.env.local` (nothing reads them).

Open questions:

- The Vercel project is live at ju-crm.vercel.app but is not in the team that holds ju-tap, as far as Claude's Vercel connection can see. Move it, or leave it where it is?
- Claude's MongoDB Atlas connection is switched off for the organisation. Recommended to leave it off: the database is reached through Maulik's Mac for testing.

Still needed from Pathik: two of his packages, one supplier itinerary, one supplier quote and one quote as he sends it today, for the JU layout.
