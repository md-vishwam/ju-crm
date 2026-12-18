# ju-crm: customer CRM for Journeys Unlimited (build spec)

Status: stage 1 in build. Agreed with Maulik on 18 Dec 2026.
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

1. **Customers and inquiries.** Travellers with ages. Source (WhatsApp, website, phone, referral), trip type (family visit, wedding, pilgrimage, holiday), destinations (any), tentative dates, departure city, flights needed, budget, next follow-up date, activity log. A warning when the same phone or email inquires again. Inquiries come in by a quick add (for WhatsApp messages) and a form for the website.
2. **Packages.** Pathik's library by destination, no prices. Upload an existing file or type day by day.
3. **Itinerary rounds.** Each version sent to the customer, what they asked to change, and each supplier request (who, when sent, when back, their file). Pathik types the JU version, starting from a copy of the last one. Sent versions never change.
4. **Quote.** Supplier lines in the supplier's currency, the exchange rate Pathik enters, one markup on the whole quote, one AUD total for the customer.
5. **Sending.** A private link where the customer approves or asks for changes, a PDF, and email from operations@journeysunlimited.au.
6. **Follow-ups.** Due today, overdue, waiting on supplier, waiting on customer, with days waiting.

Inquiry stages: New → Packages sent → With supplier → With customer → Itinerary agreed → Quote requested → Quote sent → Approved, or Lost with a reason. A hotel-only or group inquiry can skip straight to the quote.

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
- Database `jucrm` on its own MongoDB Atlas cluster.
- Email through Resend from operations@journeysunlimited.au. Every email is logged; ones that did not go out are kept in full under Admin › Emails.
- Problem alerts by email to maulik@journeysunlimited.au (Settings › Problem alerts).
- Nightly backup to a private Vercel Blob store, kept 35 days. Uploaded files live in the same store.
- Screen text is plain, with no jargon.

## 7. Still to set up (Maulik)

- A database user `ju-crm` limited to reading and writing `jucrm`, for the live site.
- The Vercel project, with its settings (see `.env.example`) and a private Blob store.
- The CNAME for crm.journeysunlimited.au.
- From Pathik: two of his packages, one supplier itinerary, one supplier quote and one quote as he sends it today.
