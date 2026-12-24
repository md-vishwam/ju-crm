/**
 * Real-browser check, with JavaScript on, at phone size and then on a desktop. It covers what the
 * flow test can't see because that one posts forms with JavaScript off: fields that appear when
 * you choose something, forms that keep what you typed when they are refused, what the browser
 * itself stops, whether every page fits a phone, and errors in the browser's console.
 *
 * It runs against a TEST database only, signed in as the flow test's admin, and everything it
 * makes is removed by the flow test's clean-up.
 *
 *   npx playwright-core install chromium                        # once on a computer
 *   npm run build && FILES_ON_DISK=1 npx next start -p 3100      # in one terminal, with MONGODB_DB=jucrm_dev
 *   node scripts/flow-test.mjs z && node scripts/flow-test.mjs a # in another: start clean, make the test admin
 *   npm run browser-check                                        # this file
 *   node scripts/flow-test.mjs z                                 # the clean-up
 *
 * Screenshots go to .data/shots (never committed): look at them before calling a screen done.
 */
import { MongoClient } from "mongodb";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

for (const f of ["crm.env.local", ".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);

const BASE = (process.env.FLOW_TEST_URL || "http://localhost:3100").replace(/\/+$/, "");
const ADMIN = "test-admin@example.invalid";
const EMAIL = "test-browser@example.invalid";
// A mobile number set aside for tests: it belongs to nobody. With its country code, so WhatsApp can be opened for it.
const PHONE = "+61 491 571 266";
const SUPPLIER = "Browser Check Supplier (test)";
const STATE_FILE = path.resolve(".data/flow-test-state.json");
const SHOTS = path.resolve(process.env.BROWSER_SHOTS || ".data/shots");
mkdirSync(SHOTS, { recursive: true });

const client = new MongoClient(process.env.MONGODB_URI.trim(), { serverSelectionTimeoutMS: 15000 });
await client.connect();
const dbName = process.env.MONGODB_DB?.trim() || "jucrm";
const db = client.db(dbName);
const col = (n) => db.collection(n);
// Never run against a database real people use: the live site's has people who are not test people.
if ((await col("users").countDocuments({ email: { $not: /@example\.invalid$/ } })) > 0) {
  console.error(`${dbName} has real people in it, so the browser check will not run there. Use a test database: MONGODB_DB=jucrm_dev.`);
  process.exit(2);
}
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
if (!state.adminPw || !(await col("users").findOne({ email: ADMIN }))) {
  console.error("The test admin is not there. Run `node scripts/flow-test.mjs a` first.");
  process.exit(2);
}

const out = [];
const check = (name, ok, detail = "") => {
  out.push(!!ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  [${String(detail).slice(0, 500)}]` : ""}`);
};
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const pdf = (name) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n% browser check ${randomBytes(4).toString("hex")}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`) });

const browser = await chromium.launch({ headless: true });
const problems = [];
let page;
const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const text = () => page.evaluate(() => document.body.innerText);
const shot = (name, p = page) => p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const go = (p) => page.goto(BASE + p, { waitUntil: "networkidle" });
const opened = (re, timeout = 30000) => page.waitForURL(re, { timeout });
const tripUrlRe = /\/trips\/[a-f0-9]{24}\?note=/;
const inquiryUrlRe = /\/inquiries\/[a-f0-9]{24}\?note=/;

try {
  // A supplier to pick. The clean-up removes every supplier named "... (test)".
  await col("suppliers").deleteMany({ name: SUPPLIER });
  const supplierId = randomBytes(12).toString("hex");
  await col("suppliers").insertOne({ _id: supplierId, name: SUPPLIER, country: "India", currency: "INR", active: true, createdAt: new Date(), createdBy: "browser-check", updatedAt: new Date() });

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  page = await phone.newPage();
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 200)}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${String(e.message).slice(0, 200)}`));

  // ---- sign in: password, then the emailed code (read from the outbox, as no email is sent here)
  await go("/login");
  await page.fill('input[name="email"]', ADMIN);
  await page.fill('input[name="password"]', state.adminPw);
  await Promise.all([opened(/\/login\/code/), page.click('button:has-text("Sign in")')]);
  const mail = (await col("outbox").find({ to: ADMIN, kind: "signin_code" }).sort({ createdAt: -1 }).limit(1).toArray())[0];
  await page.fill('input[name="code"]', /(\d{6})/.exec(`${mail.subject} ${mail.text ?? ""}`)[1]);
  await Promise.all([opened(`${BASE}/`), page.click('button:has-text("Sign in")')]);

  // ---- a booked trip added directly, for a new customer
  await go("/trips/new");
  await page.fill('input[name="firstName"]', "Test");
  await page.fill('input[name="lastName"]', "Browser Example");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="phone"]', PHONE);
  await page.fill('input[name="destinations"]', "Ladakh (browser test)");
  await page.fill('input[name="dateFrom"]', day(10));
  await page.fill('input[name="dateTo"]', day(18));
  await page.selectOption('select[name="source"]', "phone");
  await page.fill('input[name="revenueAmount"]', "5000");
  await page.fill('input[name="costAmount"]', "4200");
  await page.fill('input[name="commissionAmount"]', "0");
  check("the trip form, filled in, fits a phone", await fits());
  await shot("01-phone-trip-form");
  await Promise.all([opened(tripUrlRe), page.getByRole("button", { name: "Add trip" }).click()]);
  const c = await col("customers").findOne({ email: EMAIL });
  let t = await text();
  check("a trip that starts in the future can be added directly: it opens In progress with its number, money and profit", !!c && /JU-\d{4}-\d{3}/.test(t) && t.includes("In progress") && t.includes("Leaves in 10 days") && t.includes("AUD 800") && (await fits()), t.slice(0, 300));
  await go("/trips");
  t = await text();
  check("Trips lists it under In progress and fits a phone", t.includes("Ladakh (browser test)") && /In progress \(\d+\)/.test(t) && (await fits()), t.slice(0, 300));
  await shot("02-phone-trips");

  // ---- a traveller, with first and last name
  await go(`/customers/${c._id}`);
  const addTraveller = page.locator("form", { has: page.getByRole("button", { name: "Add traveller" }) });
  await addTraveller.locator('input[name="firstName"]').fill("Test");
  await addTraveller.locator('input[name="lastName"]').fill("Kiran");
  await addTraveller.locator('input[name="relation"]').fill("Son");
  await addTraveller.locator('input[name="age"]').fill("9");
  await addTraveller.getByRole("button", { name: "Add traveller" }).click();
  await page.getByText("Test Kiran").first().waitFor({ timeout: 30000 });
  const kiran = (await col("customers").findOne({ _id: c._id })).travellers?.[0];
  check("a traveller is added with a first and a last name", kiran?.firstName === "Test" && kiran.lastName === "Kiran" && (await fits()), JSON.stringify(kiran ?? {}));

  // ---- an inquiry: New, then Open at the first thing done
  await go(`/inquiries/new?customer=${c._id}`);
  await page.fill('input[name="destinations"]', "Bhutan (browser test)");
  await Promise.all([opened(inquiryUrlRe), page.getByRole("button", { name: "Add inquiry" }).click()]);
  const iUrl = page.url().split("?")[0];
  const iPath = iUrl.replace(BASE, "");
  const iId = iUrl.split("/").pop();
  const inquiry = () => col("inquiries").findOne({ _id: iId });
  t = await text();
  check("a new inquiry starts as New, and offers Won: start the trip", t.includes("New") && t.includes("Won: start the trip") && (await inquiry()).stage === "new" && (await fits()), t.slice(0, 300));

  // ---- Add an itinerary or quote: one form, one file each time, and the fields follow what it is
  const emailOff = (await (await fetch(`${BASE}/api/health`)).json()).email === "off";
  await page.locator("summary", { hasText: "Add an itinerary or quote" }).click();
  // Only the form on show: the page before this one (the new-inquiry form, which also has a "kind") is kept hidden in the document.
  const add = page.locator("#versions form:visible", { has: page.locator('select[name="kind"]') });
  const has = (sel) => add.locator(sel).count();
  const kinds = (await add.locator('select[name="kind"] option').allTextContents()).join(" | ");
  const ours = [await add.locator('select[name="kind"]').inputValue(), await has('select[name="fromRequestId"]'), await has('input[name="send"]'), await has('select[name="supplierId"]'), await has('input[name="ref"]')].join();
  await add.locator('select[name="kind"]').selectOption("supplier_itinerary");
  await add.locator('select[name="supplierId"]').waitFor({ timeout: 10000 });
  const theirs = [await has('select[name="fromRequestId"]'), await has('input[name="send"]'), await has('select[name="supplierId"]'), await has('input[name="ref"]'), await add.locator('input[name="backOn"]').inputValue()].join();
  check(
    "one form offers a supplier's itinerary or quote, or ours; ours has Made from and the send box, a supplier's has which supplier, the day it arrived and their reference instead",
    kinds === "Supplier itinerary | Supplier quote | Our itinerary (no prices) | Our quote (with prices)" && ours === "itinerary,1,1,0,0" && theirs === `0,0,1,1,${today}`,
    `${kinds} || ours ${ours} || theirs ${theirs}`,
  );
  await add.locator('select[name="supplierId"]').selectOption(supplierId);
  await add.locator('input[name="title"]').fill("Bhutan 10 nights, their plan");
  await add.locator('input[name="ref"]').fill("BC-2207");
  await add.locator('textarea[name="note"]').fill("Paro, Thimphu and Punakha.");
  await add.locator('input[name="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("plain text, not a file we keep") });
  await add.getByRole("button", { name: "Save" }).click();
  await page.getByRole("alert").filter({ hasText: "notes.txt can't be used." }).waitFor({ timeout: 30000 });
  const keptAdd = [await add.locator('select[name="kind"]').inputValue(), await add.locator('select[name="supplierId"]').inputValue(), await add.locator('input[name="title"]').inputValue(), await add.locator('input[name="ref"]').inputValue(), await add.locator('textarea[name="note"]').inputValue()].join(" | ");
  check(
    "a file that is not a kind we keep is refused: nothing is saved, the form stays open, says so, and keeps what was typed",
    keptAdd === `supplier_itinerary | ${supplierId} | Bhutan 10 nights, their plan | BC-2207 | Paro, Thimphu and Punakha.` && (await col("supplier_requests").countDocuments({ inquiryId: iId })) === 0 && (await text()).includes("Nothing was saved.") && (await fits()),
    keptAdd,
  );
  await shot("03-phone-add-supplier-file");
  await add.locator('input[name="file"]').setInputFiles(pdf("Supplier Bhutan plan.pdf"));
  await Promise.all([opened(/made=[a-f0-9]{24}/), add.getByRole("button", { name: "Save" }).click()]);
  await page.getByText("is saved under Suppliers").first().waitFor({ timeout: 30000 });
  t = await text();
  const request = await col("supplier_requests").findOne({ inquiryId: iId });
  check(
    "the supplier's itinerary is kept under Suppliers with its title and their reference, as sent without being asked for here, and the inquiry is no longer New",
    request?.status === "answered" && request.unasked === true && request.title === "Bhutan 10 nights, their plan" && request.ref === "BC-2207" && request.file?.name === "Supplier-Bhutan-plan.pdf" && t.includes(`${SUPPLIER}'s itinerary BC-2207 is saved under Suppliers.`) && t.includes("not asked for here") && t.includes("Their reference: BC-2207") &&
      (await inquiry()).stage === "in_discussion" && (await col("versions").countDocuments({ inquiryId: iId })) === 0,
    `${JSON.stringify(request ?? {}).slice(0, 250)} | ${t.slice(0, 200)}`,
  );
  const next = [await add.isVisible(), await add.locator('select[name="kind"]').inputValue(), await add.locator('select[name="fromRequestId"]').inputValue()].join();
  check("straight after, the form is open on our itinerary with Made from set to that file, so it reads as one flow", next === `true,itinerary,${request?._id}`, next);
  await add.locator('input[name="title"]').fill("Bhutan, 10 nights");
  await add.locator('input[name="file"]').setInputFiles(pdf("JU Bhutan itinerary.pdf"));
  await add.locator('textarea[name="note"]').fill("Our version of their plan, with a day added in Paro.");
  const waysBefore = await has('input[name="via"]');
  await add.getByLabel("Send this to the customer now").check();
  await add.locator('input[name="via"][value="link"]').waitFor({ timeout: 10000 });
  await shot("04-phone-add-our-itinerary");
  await add.getByRole("button", { name: "Save and send" }).click();
  await page.waitForTimeout(800);
  t = await text();
  check(
    "ticking send shows the three ways (email, WhatsApp, copy the link), greys out one that can't be used, and the browser will not send the form until one is chosen",
    waysBefore === 0 && (await has('input[name="via"]')) === 3 && (await add.locator('input[name="via"][value="email"]').isDisabled()) === emailOff && (await add.locator('input[name="via"][value="whatsapp"]').isEnabled()) && (await add.locator('input[name="via"][value="link"]').evaluate((el) => el.validity.valueMissing)) &&
      (await col("versions").countDocuments({ inquiryId: iId })) === 0 && t.includes("I will copy the link and send it myself") && (!emailOff || t.includes("Email is not set up on this site yet.")) && (await fits()),
    t.slice(t.indexOf("Send this to the customer now"), t.indexOf("Send this to the customer now") + 500),
  );
  await add.locator('input[name="via"][value="whatsapp"]').check();
  await Promise.all([opened(/sent=[a-f0-9]{24}/), add.getByRole("button", { name: "Save and send" }).click()]);
  await page.getByText("is saved and marked as sent today").first().waitFor({ timeout: 30000 });
  t = await text();
  const made = await col("versions").findOne({ inquiryId: iId });
  const waHref = (await page.locator("#send a", { hasText: "Send on WhatsApp" }).getAttribute("href")) ?? "";
  const waText = decodeURIComponent(waHref.split("?text=")[1] ?? "");
  check(
    "one save sends it: the version is made from the supplier's file, marked as sent, and its link is picked out with Copy and Send on WhatsApp, which carries a greeting and the customer's link to their number",
    made?.status === "sent" && made.fromRequestId === request._id && made.file?.name === "JU-Bhutan-itinerary.pdf" && t.includes(`Made from ${SUPPLIER}'s itinerary BC-2207`) && t.includes("With customer") && waHref.startsWith("https://wa.me/61491571266?text=") && waText.startsWith("Hi Test, your itinerary from Journeys Unlimited for Bhutan, 10 nights") && waText.includes(`/c/${made._id}/`) &&
      (await page.locator("#send").getByRole("button", { name: /copy/i }).count()) >= 1 && (await fits()),
    `${waHref.slice(0, 120)} | ${waText.slice(0, 200)} | ${t.slice(0, 200)}`,
  );
  await shot("05-phone-sent-link");

  // ---- Won, undone because it was a mistake, then Won again
  const startTrip = async (from, to) => {
    await go(iPath);
    await page.locator("summary", { hasText: "Won: start the trip" }).click();
    const won = page.locator("#won");
    await won.locator('input[name="dateFrom"]').fill(from);
    await won.locator('input[name="dateTo"]').fill(to);
    await won.locator('input[name="supplierRef"]').fill("BT-77");
    await Promise.all([opened(tripUrlRe), won.getByRole("button", { name: "Won: start the trip" }).click()]);
    return col("trips").findOne({ _id: page.url().split("?")[0].split("/").pop() });
  };
  const mistake = await startTrip(day(60), day(70));
  t = await text();
  check("Won opens the new trip: In progress, with its number and where it came from, and it offers to undo a mistake", mistake?.inquiryId === iId && t.includes(mistake.tripNo) && t.includes("In progress") && t.includes("Started by mistake?") && (await inquiry()).stage === "won" && (await fits()), t.slice(0, 400));
  await page.locator("summary", { hasText: "Started by mistake?" }).click();
  await shot("05b-phone-trip-undo");
  check("the trip page with the undo open fits a phone", await fits());
  await Promise.all([opened(inquiryUrlRe), page.getByRole("button", { name: "Undo: back to an inquiry" }).click()]);
  t = await text();
  check(
    "undoing it goes back to the inquiry, open again as it was, and the trip is gone",
    page.url().startsWith(iUrl) && t.includes(`Trip ${mistake.tripNo} is undone.`) && t.includes("open again (With customer)") && t.includes("Won: start the trip") && (await inquiry()).stage === "with_customer" && !(await col("trips").findOne({ _id: mistake._id })) && (await fits()),
    t.slice(0, 400),
  );
  const trip = await startTrip(day(60), day(70));
  const tripPath = `/trips/${trip._id}`;
  const theTrip = () => col("trips").findOne({ _id: trip._id });
  check("starting it again gives the same trip number back", trip.tripNo === mistake.tripNo, `${trip.tripNo} after ${mistake.tripNo}`);
  await go(iPath);
  t = await text();
  check("the inquiry is Won, points to its trip, and has nothing left to press but notes", t.includes(`This inquiry became trip ${trip.tripNo}`) && !t.includes("Won: start the trip") && !t.includes("Add an itinerary or quote") && (await page.locator('a[href$="/edit"]').count()) === 0 && (await fits()), t.slice(0, 400));

  // ---- the trip's edit form keeps what was typed when it is refused
  await go(`${tripPath}/edit`);
  await page.fill('input[name="destinations"]', "Bhutan and Sikkim (browser test)");
  await page.fill('input[name="dateFrom"]', day(70));
  await page.fill('input[name="dateTo"]', day(60));
  await page.fill('textarea[name="notes"]', "Window seats on the Paro flight.");
  await page.getByLabel(/Test Kiran/).check();
  await page.getByRole("button", { name: "Save trip" }).click();
  await page.getByRole("alert").filter({ hasText: "They come back before they leave." }).waitFor({ timeout: 30000 });
  const kept = {
    destinations: await page.inputValue('input[name="destinations"]'),
    dateFrom: await page.inputValue('input[name="dateFrom"]'),
    dateTo: await page.inputValue('input[name="dateTo"]'),
    notes: await page.inputValue('textarea[name="notes"]'),
    ticked: await page.getByLabel(/Test Kiran/).isChecked(),
  };
  check(
    "dates the wrong way round are refused, nothing is saved, and everything typed is still in the form",
    page.url().endsWith("/edit") && kept.destinations === "Bhutan and Sikkim (browser test)" && kept.dateFrom === day(70) && kept.dateTo === day(60) && kept.notes === "Window seats on the Paro flight." && kept.ticked && (await theTrip()).destinations === "Bhutan (browser test)" && (await fits()),
    JSON.stringify(kept),
  );
  await shot("06-phone-trip-edit-refused");
  await page.fill('input[name="dateTo"]', day(82));
  await Promise.all([opened(tripUrlRe), page.getByRole("button", { name: "Save trip" }).click()]);
  const edited = await theTrip();
  check("putting the date right saves it all", edited.destinations === "Bhutan and Sikkim (browser test)" && edited.dateFrom === day(70) && edited.dateTo === day(82) && edited.notes === "Window seats on the Paro flight." && edited.travellerIds.join() === kiran.id && (await text()).includes("Saved."), JSON.stringify({ d: edited.destinations, f: edited.dateFrom, t: edited.dateTo }));

  // ---- money on the trip, then cancelling asks what happened to it
  await page.locator("summary", { hasText: "Add the trip money" }).click();
  const money = page.locator("#money");
  await money.locator('input[name="revenueAmount"]').fill("6000");
  // The supplier cost starts in the supplier's own currency (INR here); this check uses AUD so the sums are known.
  const costStartsIn = await money.locator('select[name="costCurrency"]').inputValue();
  await money.locator('select[name="costCurrency"]').selectOption("AUD");
  await money.locator('input[name="costAmount"]').fill("5000");
  await money.locator('input[name="commissionAmount"]').fill("0");
  await money.getByRole("button", { name: "Save trip money" }).click();
  await page.getByText("Trip money saved.").first().waitFor({ timeout: 30000 });
  t = await text();
  check("the supplier cost starts in the supplier's currency; with money recorded, the trip shows its profit and no longer offers to undo it", costStartsIn === "INR" && (await theTrip()).money?.revenue.aud === 6000 && (await theTrip()).money.cost.aud === 5000 && t.includes("AUD 1,000") && !t.includes("Started by mistake?"), `${costStartsIn} ${JSON.stringify((await theTrip()).money ?? {}).slice(0, 300)}`);
  await page.locator("summary", { hasText: "Cancel this trip" }).click();
  const status = page.locator("#status");
  await status.locator('input[name="reason"]').fill("Customer pulled out (browser test)");
  t = await text();
  await status.getByRole("button", { name: "Cancel the trip" }).click();
  await page.waitForTimeout(800);
  check(
    "cancelling a trip with money asks what happened to it, and the browser will not send the form until one is chosen",
    t.includes("What happened to the money?") && t.includes("Everything was refunded") && t.includes("Nothing was refunded") && t.includes("Part was kept") && !(await theTrip()).cancelled && (await status.locator('input[name="money"]').first().evaluate((el) => el.validity.valueMissing)) && (await fits()),
    t.slice(t.indexOf("Cancel this trip"), t.indexOf("Cancel this trip") + 400),
  );
  await shot("07-phone-cancel-money");
  await status.getByLabel(/Everything was refunded/).check();
  await status.getByRole("button", { name: "Cancel the trip" }).click();
  await page.getByText("Everything was refunded, so the trip money is now 0.").first().waitFor({ timeout: 30000 });
  t = await text();
  const off = await theTrip();
  check(
    "choosing refunded cancels the trip, sets its money to 0 and says what it was before",
    off.cancelled?.money === "refunded" && off.money.revenue.aud === 0 && off.money.cost.aud === 0 && off.cancelled.moneyBefore?.revenue.aud === 6000 && t.includes("Cancelled") && t.includes("Before that the customer had paid AUD 6,000") && !t.includes("shows as not known") && (await fits()),
    t.slice(0, 500),
  );
  await shot("08-phone-trip-cancelled");
  await page.locator("summary", { hasText: "Cancelled by mistake?" }).click();
  await status.getByRole("button", { name: "Undo the cancellation" }).click();
  await page.getByText("The trip money is back to what it was before the cancellation.").first().waitFor({ timeout: 30000 });
  check("undoing the cancellation puts the money back", !(await theTrip()).cancelled && (await theTrip()).money.revenue.aud === 6000 && (await theTrip()).money.cost.aud === 5000);

  // ---- adding a trip for someone already on file: the warning counts their trips and inquiries
  await go("/trips/new");
  await page.fill('input[name="firstName"]', "Test");
  await page.fill('input[name="lastName"]', "Same Person");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="destinations"]', "Sikkim (browser test)");
  await page.fill('input[name="dateFrom"]', day(-30));
  await page.fill('input[name="dateTo"]', day(-22));
  await page.selectOption('select[name="source"]', "phone");
  await page.fill('input[name="revenueAmount"]', "3000");
  await page.fill('input[name="costAmount"]', "2500");
  await page.fill('input[name="commissionAmount"]', "0");
  await page.getByRole("button", { name: "Add trip" }).click();
  await page.getByText("This looks like someone already on file").waitFor({ timeout: 30000 });
  t = await text();
  check(
    "the same email is caught before anything is saved, the warning counts their trips and inquiries together, and what was typed is kept",
    t.includes("3 trips or inquiries") && t.includes("Add this trip to Test Browser Example") && (await page.inputValue('input[name="destinations"]')) === "Sikkim (browser test)" && (await col("trips").countDocuments({ customerId: c._id })) === 2 && (await fits()),
    /already on file[\s\S]{0,300}/.exec(t)?.[0],
  );
  await Promise.all([opened(tripUrlRe), page.getByRole("button", { name: "Add this trip to Test Browser Example" }).click()]);
  t = await text();
  check("choosing them adds the past trip and opens it as Travelled", t.includes("Sikkim (browser test)") && t.includes("Travelled") && t.includes("AUD 500"), t.slice(0, 300));

  // ---- the customer, the lists, and every page at phone width
  await go(`/customers/${c._id}`);
  t = await text();
  check("the customer's page lists their inquiries and their trips separately, and fits a phone", t.includes("Inquiries (1)") && t.includes("Trips (3)") && (await fits()), t.slice(0, 500));
  await shot("09-phone-customer");
  await go("/inquiries?tab=all");
  t = await text();
  check("Inquiries has New, Open, Won and Lost, and shows the won one with its trip", /New \(\d+\)/.test(t) && /Open \(\d+\)/.test(t) && /Won \(1\)/.test(t) && /Lost \(\d+\)/.test(t) && t.includes("Bhutan (browser test)") && t.includes(`Trip ${trip.tripNo}`) && (await fits()), t.slice(0, 400));
  const wide = [];
  for (const p of ["/", "/?who=all", "/inquiries", "/inquiries?tab=new", "/inquiries?tab=won", "/inquiries?tab=all", "/inquiries/new", "/trips", "/trips?tab=all", "/trips?tab=travelled", "/trips?tab=cancelled", "/trips/new", tripPath, `${tripPath}/edit`, iPath, "/customers", `/customers/${c._id}`, "/packages", "/suppliers", "/suppliers/new", "/analytics?fy=all", "/admin", "/account"]) {
    const res = await go(p);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 391) wide.push(`${p}: ${w}px`);
    if (res && res.status() >= 400) wide.push(`${p}: status ${res.status()}`);
  }
  check("no page is wider than a phone, and none fails to open", wide.length === 0, wide.join(", "));
  await go("/analytics?fy=all");
  t = await text();
  check("Analytics counts the trips with money and says which have not ended yet", t.includes("haven't ended yet") && t.includes("Ladakh (browser test)") && t.includes("Bhutan and Sikkim (browser test)") && (await fits()), t.slice(0, 500));
  await shot("10-phone-analytics");

  // ---- the same things on a desktop, for looking at
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await phone.storageState() });
  const d = await desk.newPage();
  d.on("console", (m) => m.type() === "error" && problems.push(`console (desktop): ${m.text().slice(0, 200)}`));
  d.on("pageerror", (e) => problems.push(`pageerror (desktop): ${String(e.message).slice(0, 200)}`));
  // An open inquiry, to see the add form on a supplier's quote and on our itinerary with send ticked.
  const openId = randomBytes(12).toString("hex");
  const me = await col("users").findOne({ email: ADMIN });
  await col("inquiries").insertOne({ _id: openId, inquiryNo: "INQ-9901", customerId: c._id, source: "phone", kind: "custom", tripType: "holiday", destinations: "Nepal (browser test)", flights: "unsure", travellerIds: [], stage: "in_discussion", stageSince: new Date(), ownerId: me._id, createdAt: new Date(), createdBy: me._id, updatedAt: new Date() });
  await d.goto(`${BASE}/inquiries/${openId}`, { waitUntil: "networkidle" });
  await d.locator("summary", { hasText: "Add an itinerary or quote" }).click();
  await d.locator('#versions select[name="kind"]').selectOption("supplier_quote");
  await d.locator('#versions select[name="supplierId"]').waitFor({ timeout: 10000 });
  await shot("21-desk-add-supplier-quote", d);
  await d.locator('#versions select[name="kind"]').selectOption("itinerary");
  await d.getByLabel("Send this to the customer now").check();
  await d.locator('input[name="via"][value="link"]').waitFor({ timeout: 10000 });
  await shot("21b-desk-add-our-itinerary-send", d);
  for (const [n, p] of [["22-desk-inquiry-won", iPath], ["23-desk-trip", tripPath], ["24-desk-trip-edit", `${tripPath}/edit`], ["25-desk-trips", "/trips?tab=all"], ["26-desk-inquiries", "/inquiries?tab=all"], ["27-desk-customer", `/customers/${c._id}`]]) {
    await d.goto(BASE + p, { waitUntil: "networkidle" });
    if (n === "23-desk-trip") await d.locator("summary", { hasText: "Cancel this trip" }).click();
    await shot(n, d);
  }
  check("the desktop pages opened for their screenshots", true);
  await desk.close();
} catch (e) {
  check("the browser check ran to the end", false, e.stack ?? e.message);
  if (page) await shot("99-failure").catch(() => {});
}
check("no errors in the browser's console", problems.length === 0, problems.join(" || "));
await browser.close();
await client.close();
const failed = out.filter((ok) => !ok).length;
console.log(`\n${out.length - failed} of ${out.length} browser checks passed. Screenshots are in ${SHOTS}. Clean up with: node scripts/flow-test.mjs z`);
process.exit(failed ? 1 : 0);
