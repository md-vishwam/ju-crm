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
| Inquiry | A customer asking about a trip, and the talking, itineraries and quotes that follow. No money changes hands and nothing is booked on an inquiry. It is New, Open, Won or Lost. |
| Trip | What a won inquiry becomes: money starts changing hands and bookings are made. A trip can also be added directly when it was booked or taken outside JU Customers. It is In progress, In transit, Travelled or Cancelled. |
| Package | A ready-made itinerary in Pathik's library. No prices. |
| Itinerary | A customer's own version: a package copied to the inquiry and changed for them, or built from nothing. No prices yet. |
| Quote | The agreed itinerary with a price, sent to the customer. |
| Booking | One item booked for a trip (a hotel, a transfer, a tour), from stage 2. (Pathik first called an approved quote a "package"; in both apps a package is the library item.) |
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

Built so far: all of stage 1 (1 to 7), plus the supplier list. Next: the go-live list, then stage 2.

1. **Customers and inquiries.** Travellers with ages. Source (WhatsApp, website, phone, referral), trip type (family visit, wedding, pilgrimage, holiday), destinations (any), tentative dates, departure city, flights needed, budget, next follow-up date, activity log. A warning when the same phone or email inquires again. Inquiries come in by a quick add (for WhatsApp messages) and a form for the website.
2. **Packages.** Pathik's library by destination, no prices. Upload an existing file or type day by day.
3. **Rounds.** Each supplier request (who, for an itinerary or a price, when sent, when back, their file) and each version made for the customer (the Journeys Unlimited file, when sent, what they said). Sent versions never change.
4. **Prices on a quote.** A quote is a version with prices. It has one or more options (hotel grades, say), each with a price per person in the currency the customer will pay in (AUD unless they pay from India in INR) and the number of people. Staff only: the supplier's amount and currency, the exchange rate Pathik enters, and a markup percentage. The CRM works out a suggested price per person; Pathik can type over it and sees the margin he ends up with.
5. **Sending.** A private link that shows the Journeys Unlimited file and the options, where the customer approves one option or asks for changes; and email from operations@journeysunlimited.au. The PDF is the file Pathik uploaded.
6. **Follow-ups.** Due today, overdue, waiting on supplier, waiting on customer, with days waiting.
7. **Team.** Who looks after each inquiry, handing over, tasks and notes for each other (asked for on 21 Dec 2026, with Apurva likely to join).
8. **Inquiries and trips are two things** (asked for on 23 Dec 2026; this replaces the Approved and Travelled stages).
   - **An inquiry** is the talking and quoting. Its tabs are New (nothing done yet), Open (being worked on, each with its status), Won and Lost. A New inquiry becomes Open at the first thing done on it: packages sent, a supplier asked, a follow-up logged or a note written. When the customer accepts a quote the inquiry is Quote accepted, still an inquiry.
   - **Won** is a button staff press, "Won: start the trip", which asks for the trip's dates and supplier. It closes the inquiry and starts a trip from it, saved together or not at all: there is never a won inquiry with no trip. From stage 2, raising the invoice does this. A trip started by mistake can be undone from the trip's page ("Started by mistake?") while it has no money and no documents: the trip is removed, its notes, history and tasks go back to the inquiry, the inquiry is open again as it was (status and follow-up), and its JU number is given back if it was the latest.
   - **A trip** has its own number (JU-2026-001, by the year it started), dates, travellers, supplier and supplier's reference, money, documents, tasks, notes, history and the person looking after it. It starts from a won inquiry, or is added directly with "+ Add a past or booked trip" when it was booked or taken with no inquiry.
   - **A trip's status follows its dates:** In progress until the day it starts, In transit until the day it ends, Travelled from the day after. Nothing is pressed and no overnight job is involved. Cancelled is recorded by hand with a reason, and can be undone; a cancelled trip stays on record. When the trip has money recorded, cancelling asks what happened to it, because Analytics counts whatever the trip money says: everything refunded (the amounts become 0; what they were is kept, and undoing the cancellation puts them back unless the money was changed by hand since), nothing refunded (kept as it is), or part kept (kept, and the money form opens to change it). A cancelled trip's 0 revenue is a real answer, not "not known".
   - A customer has a list of inquiries and a list of trips.
9. **Trip money.** The revenue, what was paid to the supplier, and the commission (a minus number when Journeys Unlimited paid one out), each in its own currency. All three are required when the money is filled in; 0 is a real answer (revenue 0 means not known). A trip added directly records it straight away; a trip won from an inquiry records it when it is known, and from stage 2 payments fill it in. The form asks who the customer paid: Journeys Unlimited, or the supplier directly. Paid directly, the amount is typed once and counts as both revenue and supplier cost, so the profit is the commission the supplier paid. The AUD value uses the European Central Bank rate for the day the trip ends, or a rate typed over it, and is kept fixed once saved. Profit = revenue − supplier cost + commission.
10. **Trip documents.** Any trip, past ones included, can hold documents (quote, invoice, receipt, ticket, itinerary, other) as PDF, Word or pictures up to 4 MB each. All staff can see and add them; only admins delete. Passports are never added here.
11. **Analytics** (admins only). Revenue, supplier cost, commission and profit from trips, for an Australian financial year (July to June) or all time: totals, two monthly charts, and tables by who the customer paid, by supplier and by destination. Each trip counts in the month it ends. It says how many trips have no money recorded, how many have revenue 0, how many have not ended yet, and how many are cancelled.

Inquiry statuses: New, then (under Open) In discussion → Packages sent → With supplier → With customer → Itinerary agreed → Quote requested → Quote sent → Quote accepted, then Won (it became a trip), or Lost with a reason. A hotel-only or group inquiry can skip straight to the quote.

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
- **Packages sent:** on an inquiry Pathik ticks the packages he sent. Each is written in the history with the name it had then, and a New inquiry moves to Packages sent. He sends the package file himself; the customer link is for itineraries and quotes.
- **A supplier** has a name, country, the places they cover, a contact person, phone, email, the currency they quote in (a three-letter code) and notes.
- **Nothing is deleted.** A package is marked "No longer offered" and a supplier "No longer used", which hides them from pick lists.
- **File uploads on the live site need its R2 bucket** (go-live list, item 3). Until then the package form says files can't be added there; typed packages work everywhere.
- The four admin screens sit behind one Admin link, so the header fits on a phone.

How rounds work (built 19 Dec 2026):

- **Two lists on every inquiry.** *Suppliers*: what was asked of each supplier and what came back. *Versions for the customer*: each itinerary or quote sent, newest first, numbered v1, v2 and so on.
- **A supplier request** records the supplier, whether it is for an itinerary or a price, what was asked, the day it was sent and, when the answer arrives, the day, their file and a line about it. A request can be cancelled; it is never deleted.
- **A version** is the Journeys Unlimited file Pathik makes (as today, in Word), with a title, a note on what is in it or what changed, and the supplier answer it was made from. Without prices it is an itinerary; with prices it is a quote. One form, "Add an itinerary or quote", adds either a supplier's file or ours, one file each time. "What it is" is Supplier itinerary, Supplier quote, Our itinerary or Our quote, and the fields follow it:
  - **A supplier's** asks which supplier sent it, the day it arrived, a title (optional), their own reference (optional, so it is clear which document is meant), the file and a note. It is kept under Suppliers: as that supplier's answer if they were asked here and are still waiting, otherwise as "not asked for here". The customer never sees it. Straight after, the form is open on ours with "Made from" set to that file, so the two steps read as one flow. While a supplier is being waited for, the form starts on their file with that supplier chosen.
  - **Ours** asks what it was made from (one of the suppliers' files saved on the inquiry, named by supplier and reference, or our own work), a title, the file and a note, and has a tick box "Send this to the customer now". Ticked, it asks how: by email (sent from the CRM as soon as it is saved), on WhatsApp (marked as sent, with a "Send on WhatsApp" button that opens WhatsApp on the customer's number with the message and link ready), or by copying the link. Each sends the customer's private link, never the file as an attachment. A quote has no tick box: it goes on to its prices first and is sent once it has them.
  - When the form is refused, nothing is saved and what was typed is kept (a chosen file has to be chosen again). If the version is saved but the email does not go out, the page says it is saved and not sent. It can be saved first and sent later, or saved and marked as sent in one go. A version made by mistake can be discarded before it is sent.
- **A sent version never changes.** The customer's answer is recorded on it: accepted, or what they want changed. The next round is a new version. Sending a newer version marks an older unanswered one as replaced.
- **The stage moves by itself:** asking for an itinerary → With supplier; asking for a price → Quote requested; an itinerary sent → With customer; a quote sent → Quote sent; an itinerary accepted → Itinerary agreed; a quote accepted → Quote accepted. Any open status can still be chosen by hand; Won is only reached by starting the trip.
- **Whose move it is follows what is recorded, not only the stage.** When every supplier asked has answered, or the customer has answered every version sent, the inquiry is "your move" on the page and on Follow-ups, and the waiting clock starts again from that moment.
- **Files** are the supplier's own and the Journeys Unlimited one, kept privately (see How it runs) and opened only by someone signed in. The customer sees the Journeys Unlimited file through their private link (below).

How prices work (built 20 Dec 2026):

- **A quote is a version with prices.** Saving a quote goes straight on to its prices page. It can't be marked as sent until it has at least one priced option.
- **For the whole quote:** the currency the customer pays in (AUD unless they pay from another country) and the markup. The markup starts from the usual markup in Settings and can be changed for that quote; it is kept on the quote, so changing Settings later never shifts an old quote.
- **Each option** (up to 6) has the name the customer sees, the number of people and the price per person. Staff can also type what the supplier charges for everyone, its currency and, when that differs from the quote's, the exchange rate as people say it: "1 AUD = 58.2 INR".
- **The CRM suggests a price per person:** the supplier's amount in the quote's currency, plus the markup, shared between the people, rounded up to a whole unit. Pathik can use it or type his own; the margin he ends up with shows beside it, and a price below cost is flagged.
- **On the inquiry** each option reads "AUD 3,685 per person, AUD 14,740 for 4 people", with a staff line for the supplier's amount and the margin.
- **Once sent, the prices are fixed.** A change of price is a new version.
- **The customer's yes names an option.** With one option it is that one; with more, the answer must say which. The chosen option is marked and written in the history.

How the customer link works (built 20 Dec 2026):

- **Every sent version has one private link.** No login. It appears on the inquiry with a Copy button, so Pathik can paste it into WhatsApp, and the last day it works.
- **What the customer sees:** the title, the Journeys Unlimited file to open or download and, on a quote, each option's price per person and total. Never the supplier's amounts, the exchange rate, the markup, the margin or staff notes.
- **What the customer can do:** "Accept" (choosing the option on a quote with more than one) with an optional line, or "Ask for changes" saying what they want. Either is recorded exactly as when staff record it (the stage moves, the history says it came from their link) and everyone who signs in gets an email saying what the customer answered.
- **One answer per link.** Once answered, the link only says what was answered. After a yes the file can still be opened; after a request for changes, or once a newer version is sent, it can't.
- **A link stops working** 30 days after the version was sent, when it is answered or replaced, or if the version is discarded. A dead link shows one plain page that says to contact Journeys Unlimited, whatever the reason.
- **"Email it"** sends the link from operations@journeysunlimited.au to the customer's email (which can be typed over) with an optional line from Pathik, and marks a version not yet sent as sent that day. If the email does not go out, nothing is marked. Replies go to operations@. Real sending needs the email key (go-live list); until then the page says so and the link is copied by hand.
- **The link is hard to guess and is not kept anywhere.** It is worked out from a secret only the site knows, so a copy of the database does not contain working links. Tries at answering are limited (20 in 15 minutes).
- **The page tells browsers** not to pass its address to other sites and search engines not to list it.

How the team works (built 21 Dec 2026):

- **One person looks after each inquiry.** Whoever adds it, until it is handed over. One person, not several, so nobody assumes the other is on it. An inquiry with nobody, or with someone whose access was removed, counts as everyone's.
- **Handing over** says who to and, optionally, where things stand. It goes in the history ("Handed over from Pathik to Maulik. …"). On a customer's page one button hands over all their open inquiries. Anyone can hand over anything; the history records who did.
- **Tasks:** what to do, who does it and, if needed, by which day. A task can be on an inquiry (and goes in its history), on a customer, or on its own. It stays open until someone ticks it done; it is never deleted.
- **Notes for someone:** a note in an inquiry's history can be addressed to one person. It shows on their Follow-ups under "Notes for you" until they press Seen, and the history shows whether it was seen.
- **Follow-ups shows your own work first:** your inquiries, anything nobody looks after, your tasks, notes for you, and tasks you gave others. "Everyone's" shows the whole team, saying who looks after what. The Inquiries list can be filtered by who looks after them.
- **No emails for any of this** (Maulik's choice): it all shows on Follow-ups. A customer's answer on their link is emailed to the person looking after the inquiry (everyone, if nobody is).
- **New people** (Apurva) are added under Admin › People. Staff can do all the customer work; only admins see People, Backups and Settings. Someone invited can be given work before they first sign in.
- **Website inquiries** go to one person chosen in Settings (Maulik for now, his choice, so he sees how it goes).

How the website form works (built 21 Dec 2026):

- **Its own page,** customers.journeysunlimited.au/plan-a-trip, with no sign-in. The website gets a button that links to it.
- **It asks for** name, a phone or an email (one is enough), where, what they are looking for (ideas, a planned trip, a group tour, one hotel or service), the kind of trip, dates or roughly when, adults and children, flying from, flights, an optional budget, and anything else.
- **Each one becomes an inquiry** from the Website, with a follow-up today ("Reply within a day"), looked after by the person in Settings (with nobody chosen, it shows on everyone's Follow-ups). The visitor sees a thank-you page with the inquiry's reference.
- **A phone or email already on file** links the inquiry to that customer (one with both comes first). The customer's details are never changed from the public form: anything that differs is written in the inquiry's notes for staff to check, and staff are told if several customers matched.
- **Robots are turned away:** a hidden box people never see (filled in: thanked, nothing kept), a signed stamp of when the form was shown (sent within 3 seconds: asked to check and send again), at most 5 from one place an hour and 60 in all an hour (then a problem alert).
- **No email** goes to staff or the visitor (Maulik's choice for team notices). It shows on Follow-ups.

What Pathik's sample files showed (19 Dec 2026; kept in `docs/` on Maulik's Mac, never in the repo):

- The Journeys Unlimited version of a supplier's itinerary is the supplier's Word file with the logo and footer swapped and the price changed. Same wording, photos and layout.
- The itinerary and the price are one document: days, hotels by city, what is and is not included, conditions, and the cost.
- Journeys Unlimited prices per person, and offers options (two hotel grades, each with its own hotel list). The supplier quotes one lump sum for the party in its own currency.
- A supplier's file can be an unpriced day-by-day itinerary with a version number.

Decisions:

- **The customer's document stays a file.** Pathik makes it as he does today and uploads it. Retyping a 25-day itinerary with two hotel tables into forms each round would be slower than his Word edit, so the CRM does not ask for it (this replaces "Pathik types it in").
- **No layout generated by the CRM for now.** Making the Journeys Unlimited version from the supplier's file automatically would need AI to read the file, which Maulik ruled out. To revisit after stage 1.
- **Prices per person, per option**, in the currency the customer will pay in (replaces "one total").
- **Pricing rule:** exchange rate plus a markup percentage, kept as two separate numbers so the margin shows; Pathik can type over the result. The usual percentage sits in Settings.
- **Who is paid** (Journeys Unlimited, or the supplier direct when the customer pays in INR) is recorded with each payment in stage 2.
- No customer logins.

### Stage 2: booking to travel

Everything here happens on a trip (see item 8 above). Raising the first invoice is what turns a won inquiry into a trip, in place of the button. A trip that is In progress then has its own steps: invoice raised, part payments against a schedule, bookings made by the supplier as conditions are met, the final invoice paid, every booking made, and a final confirmation raised that confirms the trip. While it is In transit the customer may need support or ask for more, which can mean further payments and bookings until the journey is over.

Customer and supplier payments fill in the trip's Trip money by themselves, so it is only typed by hand for past trips (decided 23 Dec 2026). Invoices with payment terms (the CRM produces the invoice PDF; a link to accounting software is to be looked at then), customer payments, supplier invoices and payments with the real exchange rate, margin, a booking per quote line, customer updates, passport details (collected only at booking, shown to few people, deleted after travel), changes during travel.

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
- Repo `md-vishwam/ju-crm`. Pushing `main` deploys on Vercel. Live address: customers.journeysunlimited.au.
- Database `jucrm` on its own MongoDB Atlas cluster (project and cluster separate from ju-tap's), in Sydney. Network access is open to all addresses, which Vercel needs, so the database password is the only lock.
- Work happens on a branch. `main` is the live site: merge only what has passed the tests.
- Email through Resend from operations@journeysunlimited.au. Every email is logged in the database's outbox. There is no Emails screen (removed 22 Dec 2026 at Maulik's request): a failed email raises a problem alert.
- Problem alerts by email to maulik@journeysunlimited.au (Settings › Problem alerts).
- Files and backups live in a private Cloudflare R2 bucket (chosen 19 Dec 2026 over Vercel's storage: more free room, and the files and backups sit outside Vercel). Nothing in it has a public address. Nightly backup under `backups/`, kept 35 days. Two buckets, each with its own key: `ju-crm-dev` for Maulik's Mac and testing, and one for the live site.
- Screen text is plain, with no jargon.

## 7. Go-live list

Maulik asked (19 Dec 2026) for these to wait until every stage 1 feature is built. Do them then, in this order.

1. **A database user `ju-crm`** limited to reading and writing `jucrm`, with a long random password. Put it in Vercel's `MONGODB_URI`. Until then the live site and the Mac use `maulik_db_user`, an admin for the whole cluster.
2. **Vercel settings** (names in `.env.example`): `RESEND_API_KEY`, `EMAIL_FROM=operations@journeysunlimited.au`, `CRON_SECRET`, `ALERT_EMAIL`, `APP_URL`. `MONGODB_URI` and `SESSION_SECRET` are already there.
3. **The live site's R2 bucket:** a second bucket (not `ju-crm-dev`), location Oceania, with its own API token limited to that bucket (Object Read & Write). Put `R2_BUCKET_URL`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in Vercel. Check the bucket's Settings page shows it landed in Oceania; `/api/health` should then say `"fileStorage":"r2"`.
4. **The address** customers.journeysunlimited.au: add it to the Vercel project, then the CNAME in GoDaddy.
5. **The first people:** Pathik and Maulik as admins (`SEED_STAFF`, then `npm run db:seed`). Each chooses a password from an emailed link.
6. **Check on the live site:** sign in with a real emailed code, send a test alert, press "Back up now" and download it, confirm operations@ is a mailbox Pathik reads.
7. **Website inquiries:** in Settings, choose Maulik under "Website inquiries", then add a "Plan a trip" button on journeysunlimited.au that links to customers.journeysunlimited.au/plan-a-trip.
8. **Tidy:** remove `MONGODB_USERNAME` and `MONGODB_PASSWORD` from `crm.env.local` (nothing reads them).

Open questions:

- The Vercel project is live at ju-crm.vercel.app but is not in the team that holds ju-tap, as far as Claude's Vercel connection can see. Move it, or leave it where it is?
- Claude's MongoDB Atlas connection is switched off for the organisation. Recommended to leave it off: the database is reached through Maulik's Mac for testing.

Still to ask Pathik: when a customer pays a supplier direct in INR, how does Journeys Unlimited's margin come back today (a commission from the supplier, or a separate fee)? It decides how stage 2 records those payments.
