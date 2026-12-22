import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { contactOf, createCustomer, CrmError, CustomerInput, findByContact } from "./customers";
import { collections } from "./db";
import { createInquiry, type Actor, InquiryInput } from "./inquiries";
import { daysBetween, isDay } from "./inquiry-rules";
import { fullName, splitName } from "./names";
import { getSettings } from "./settings";
import { listTeam } from "./team";

/**
 * The public form on the website (/plan-a-trip). Nobody signs in. What comes in is kept as a new
 * inquiry and never changes a customer already on file: a matching phone or email only links the
 * inquiry to them, and anything that differs is written in the inquiry's notes for staff to check.
 */

export const WEBSITE: Actor = { uid: "website", name: "Website form" };

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const text = (max: number, tooLong: string) => z.preprocess(blank, z.string().trim().max(max, tooLong).optional());
const day = (what: string) => z.preprocess(blank, z.string().refine(isDay, `${what} is not a real date.`).optional());
const count = (what: string, max: number) =>
  z.preprocess((v) => (blank(v) === undefined ? 0 : v), z.coerce.number(`${what}: type a number.`).int(`${what}: type a whole number.`).min(0, `${what} can't be below 0.`).max(max, `${what}: at most ${max}.`));

export const WebInquiryInput = z
  .preprocess(
    (raw) => {
      if (!raw || typeof raw !== "object") return raw;
      const r = raw as Record<string, unknown>;
      if (blank(r.firstName) === undefined && typeof r.name === "string" && r.name.trim()) {
        const [firstName, lastName] = splitName(r.name);
        return { ...r, firstName, lastName };
      }
      return r;
    },
    z.object({
    firstName: z.string("Please tell us your first name.").trim().min(1, "Please tell us your first name.").max(60, "Your first name is too long."),
    lastName: z.preprocess(blank, z.string().trim().max(60, "Your last name is too long.").optional()),
    phone: text(40, "That phone number is too long."),
    email: z.preprocess(blank, z.email("That email address doesn't look right.").max(200).optional()),
    kind: z.enum(["ideas", "custom", "group", "single"], "Please choose what you are looking for."),
    tripType: z.enum(["holiday", "family_visit", "wedding", "pilgrimage", "other"], "Please choose the kind of trip."),
    destinations: z.string().trim().min(2, "Please tell us where you would like to go.").max(200, "Please keep the places shorter."),
    dateFrom: day("The start date"),
    dateTo: day("The end date"),
    datesNote: text(120, "Please keep the dates note shorter."),
    departureCity: text(80, "Please keep the city shorter."),
    flights: z.enum(["yes", "no", "unsure"], "Please say whether you need flights."),
    adults: count("Adults", 99),
    children: count("Children", 30),
    budgetAmount: z.preprocess(blank, z.coerce.number("The budget is a number of dollars.").min(1, "The budget is a number of dollars.").max(10_000_000, "The budget is a number of dollars.").optional()),
    budgetPer: z.enum(["person", "total"]).default("total"),
    message: text(3000, "Please keep the message under 3,000 characters."),
    })
      .refine((v) => v.phone || v.email, { message: "Please give us a phone number or an email address, so we can reply.", path: ["phone"] })
      .refine((v) => !v.dateFrom || !v.dateTo || daysBetween(v.dateFrom, v.dateTo) >= 0, { message: "The end date is before the start date.", path: ["dateTo"] })
      .refine((v) => v.adults + v.children > 0, { message: "Please say how many people are travelling.", path: ["adults"] }),
  )
  .transform((v) => ({ ...v, name: fullName(v.firstName, v.lastName) }));
export type WebInquiryInput = z.infer<typeof WebInquiryInput>;

// ---------------------------------------------------------------- a stamp against robots

/** Robots post the form at once; people take a few seconds. A stamp records when the form was shown. */
const MIN_SECONDS = 3;
const MAX_HOURS = 24;

function secret(): string {
  const s = process.env.SESSION_SECRET?.trim();
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  return s;
}

const sign = (t: string) => createHmac("sha256", secret()).update(`ju-crm website form v1|${t}`).digest("base64url");

/** When the form was shown, signed, so it can't be made up. */
export function formStamp(now = Date.now()): string {
  const t = String(now);
  return `${t}.${sign(t)}`;
}

/** "ok", "fast" (sent too soon after it was shown), or "bad" (no stamp, a made-up one, or a day old). */
export function checkStamp(stamp: string, now = Date.now()): "ok" | "fast" | "bad" {
  const m = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(stamp);
  if (!m) return "bad";
  const a = Buffer.from(m[2]);
  const b = Buffer.from(sign(m[1]));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return "bad";
  const age = now - Number(m[1]);
  if (age < MIN_SECONDS * 1000) return "fast";
  if (age > MAX_HOURS * 3600 * 1000) return "bad";
  return "ok";
}

// ---------------------------------------------------------------- receiving it

/** What staff should check when the form matched someone already on file but said something else. */
export function differences(theirs: { name: string; phone?: string; email?: string }, onFile: { name: string; phone?: string; email?: string }): string[] {
  const out: string[] = [];
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  if (norm(theirs.name) !== norm(onFile.name)) out.push(`name "${theirs.name}"`);
  if (theirs.phone && theirs.phone !== onFile.phone) out.push(`phone ${theirs.phone}`);
  if (theirs.email && theirs.email !== onFile.email) out.push(`email ${theirs.email}`);
  return out;
}

/**
 * Keeps a website inquiry: links it to the customer already on file with this phone or email, or
 * makes a new customer. It is looked after by the person chosen in Settings, with a follow-up today.
 * Returns the inquiry's number.
 */
export async function receiveWebInquiry(input: WebInquiryInput, today: string): Promise<string> {
  let contact;
  try {
    contact = contactOf(input);
  } catch (e) {
    if (e instanceof CrmError) throw new CrmError("That phone number doesn't look right. Please check the digits, with the country code if you are outside Australia.");
    throw e;
  }
  // More than one customer can share a phone (a family). One with both the phone and the email
  // comes first, then the first on file; staff are told there were several.
  const both = (c: { phoneKey?: string; email?: string }) => !!contact.phoneKey && !!contact.email && c.phoneKey === contact.phoneKey && c.email === contact.email;
  const matches = (await findByContact(contact)).sort((a, b) => Number(both(b)) - Number(both(a)));
  const existing = matches[0];
  const notes: string[] = [];
  let customerId: string;
  if (existing) {
    customerId = existing._id;
    const diff = differences({ name: input.name, ...contact }, existing);
    const by = contact.phoneKey && existing.phoneKey === contact.phoneKey ? "phone" : "email";
    notes.push(`From the website form. Linked to this customer by their ${by}.${diff.length ? ` On the form they gave: ${diff.join(", ")}. Their details on file were not changed.` : ""}`);
    if (matches.length > 1) notes.push(`${matches.length} customers have this phone or email. Check it is the right one.`);
  } else {
    customerId = await createCustomer(WEBSITE, CustomerInput.parse({ firstName: input.firstName, lastName: input.lastName, phone: input.phone, email: input.email }));
    notes.push("From the website form. New customer.");
  }

  const s = await getSettings();
  const team = await listTeam();
  const owner = team.find((m) => m._id === s.websiteOwnerId)?._id ?? null;

  const details = InquiryInput.parse({
    source: "website",
    kind: input.kind,
    tripType: input.tripType,
    destinations: input.destinations,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    datesNote: input.datesNote,
    departureCity: input.departureCity,
    flights: input.flights,
    adults: input.adults,
    children: input.children,
    travellerIds: [],
    budgetAmount: input.budgetAmount,
    budgetPer: input.budgetPer,
    message: input.message,
    notes: notes.join(" "),
  });
  const id = await createInquiry(WEBSITE, customerId, details, { on: today, note: "New from the website. Reply within a day." }, today, owner);
  const { inquiries } = await collections();
  return (await inquiries.findOne({ _id: id }, { projection: { inquiryNo: 1 } }))!.inquiryNo;
}
