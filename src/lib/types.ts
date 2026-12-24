/**
 * What is stored in the database: the people who sign in, the plumbing, customers, inquiries,
 * packages and suppliers. Itineraries and quotes are added as each screen is built.
 */

/** Both kinds of people are Journeys Unlimited staff. Admins also manage people, settings and backups. */
export type Role = "admin" | "staff";

export interface UserDoc {
  _id: string;
  email: string;
  name: string;
  role: Role;
  /** invited: added by an admin, has not chosen a password yet. */
  status: "invited" | "active" | "disabled";
  passwordHash?: string;
  /** Goes up when the password changes, which signs out every other session. */
  sessionVersion?: number;
  passwordChangedAt?: Date;
  createdAt: Date;
  lastLoginAt?: Date;
}

export interface TokenDoc {
  _id: string; // sha256 of the token
  type: "reset" | "invite" | "signin";
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt?: Date;
  /** Sign-in codes: sha256 of the token and the 6 digits, and wrong tries so far. */
  codeHash?: string;
  attempts?: number;
}

export interface RateLimitDoc {
  _id: string; // bucket:key
  count: number;
  resetAt: Date;
}

/** Every email the app sends. The body is kept only when it was not sent. */
export interface OutboxDoc {
  _id: string;
  kind: string;
  to: string;
  subject: string;
  status: "sent" | "not_sent" | "failed";
  providerId?: string;
  error?: string;
  html?: string;
  text?: string;
  createdAt: Date;
}

export interface SettingsDoc {
  _id: "settings";
  /** Who gets problem alerts (emails that did not go out, server errors, the nightly backup). Empty: every admin. */
  alertEmails?: string[];
  /** The usual markup on a quote, as a percentage. Each new quote starts with it and can change it. */
  markupPct?: number;
  /** Who looks after inquiries from the website form. Absent: nobody, so they show on everyone's Follow-ups. */
  websiteOwnerId?: string;
  updatedAt?: Date;
  updatedBy?: string;
}

// ---------------------------------------------------------------- customers

/** Someone who travels with the customer. Kept on the customer and picked for each inquiry. */
export interface Traveller {
  id: string;
  /** The full name, first and last joined: what lists and labels show. */
  name: string;
  firstName?: string;
  lastName?: string;
  /** How they relate to the customer, in the staff member's words: "Wife", "Son", "Mother". */
  relation?: string;
  /** Their age as told on ageNotedOn. Dates of birth are only collected at booking. */
  age?: number;
  ageNotedOn?: string; // YYYY-MM-DD, Sydney
}

export interface CustomerDoc {
  _id: string;
  /** First and last name together, as shown and searched. */
  name: string;
  /** Kept since 23 Dec 2026; older records have only `name`. */
  firstName?: string;
  lastName?: string;
  /** As staff see it, e.g. +61 412 345 678. */
  phone?: string;
  /** Digits only, with the country code when known. The same phone always gives the same key. */
  phoneKey?: string;
  email?: string; // lower case
  /** Where they live, in a few words. */
  suburb?: string;
  notes?: string;
  travellers: Traveller[];
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

// ---------------------------------------------------------------- inquiries and trips

/** An amount in its own currency, with the rate used and what it came to in AUD, fixed when saved. */
export interface TripAmount {
  amount: number;
  currency: string;
  /** How many of `currency` make 1 AUD. 1 for AUD. */
  rate: number;
  /** "ecb" when filled in from the European Central Bank's rate for `rateDate`; "typed" when someone typed it. */
  rateSource: "ecb" | "typed" | "same";
  rateDate?: string;
  aud: number;
}

/** Who the customer paid: Journeys Unlimited, or the supplier directly (who then pays a commission). */
export type PaidTo = "ju" | "supplier";

/** What a trip brought in and cost. Profit = revenue - cost + commission, in AUD. */
export interface TripMoney {
  /** Missing on older records: Journeys Unlimited. With "supplier", cost is the same as revenue. */
  paidTo?: PaidTo;
  /** What the customer paid for the trip. 0 means not known. */
  revenue: TripAmount;
  /** What Journeys Unlimited paid the supplier. 0 when nothing was paid. */
  cost: TripAmount;
  /** Commission earned (negative: paid out). 0 when there was none. */
  commission: TripAmount;
  updatedAt: Date;
  updatedBy: string;
}

/**
 * Where an inquiry is up to. "new": nothing done yet. The ones in between are open: someone is
 * working on it. "won": it became a trip. "lost": not going ahead. No money changes hands and
 * nothing is booked on an inquiry; that is a trip.
 */
export type InquiryStage = "new" | "in_discussion" | "packages_sent" | "with_supplier" | "with_customer" | "itinerary_agreed" | "quote_requested" | "quote_sent" | "quote_accepted" | "won" | "lost";
export type InquirySource = "whatsapp" | "website" | "phone" | "referral" | "other";
/** What the customer is after, which decides how much of the flow is needed. */
export type InquiryKind = "ideas" | "custom" | "group" | "single";
export type TripType = "family_visit" | "wedding" | "pilgrimage" | "holiday" | "other";
export type LostReason = "price" | "booked_elsewhere" | "no_reply" | "changed_plans" | "could_not_do" | "other";

export interface InquiryDoc {
  _id: string;
  inquiryNo: string; // INQ-1001
  /** Set when it is won: the trip it became, that trip's number, and how the inquiry stood just before (to go back to if the trip was started by mistake). */
  tripId?: string;
  tripNo?: string;
  wonFrom?: { stage: InquiryStage; followUpOn?: string; followUpNote?: string };
  customerId: string;
  source: InquirySource;
  /** Who sent them, for a referral. */
  referredBy?: string;
  kind: InquiryKind;
  tripType: TripType;
  destinations: string;
  /** Tentative travel dates, YYYY-MM-DD. */
  dateFrom?: string;
  dateTo?: string;
  /** "Flexible in January", "school holidays". */
  datesNote?: string;
  departureCity?: string;
  flights: "yes" | "no" | "unsure";
  adults?: number;
  children?: number;
  /** Which of the customer's travellers are going. */
  travellerIds: string[];
  /** In AUD. */
  budget?: { amount: number; per: "person" | "total" };
  /** What the customer wrote, pasted in. */
  message?: string;
  notes?: string;
  stage: InquiryStage;
  /** When it entered this stage: "days waiting" counts from here. */
  stageSince: Date;
  lost?: { reason: LostReason; note?: string };
  /** The day to follow up, YYYY-MM-DD in Sydney. */
  followUpOn?: string;
  followUpNote?: string;
  /** Packages sent to the customer, oldest first. The name is kept as it was when sent. */
  packagesSent?: { packageId: string; name: string; at: Date; by: string }[];
  /**
   * Supplier requests still waiting for an answer, and versions the customer has not answered yet.
   * Absent until the first request or version is added; kept in step by lib/rounds.ts. They decide
   * whose move it is (see waitingOn in round-rules.ts).
   */
  openRequests?: number;
  openVersions?: number;
  /**
   * The person looking after it: whoever added it, until it is handed over. Absent means nobody,
   * and then it shows on everyone's Follow-ups.
   */
  ownerId?: string;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

/**
 * A trip: it starts when an inquiry is won (the invoice is raised), or is added directly when it
 * was booked or taken outside JU Customers. Money changes hands and bookings are made on a trip.
 * Its status follows its dates (see trip-rules.ts); only a cancellation is stored.
 */
export interface TripDoc {
  _id: string;
  tripNo: string; // JU-2026-001, by the year it was started
  customerId: string;
  /** The inquiry it was won from. Absent when the trip was added directly. */
  inquiryId?: string;
  inquiryNo?: string;
  /** The quote the customer accepted, when there was one. */
  versionId?: string;
  destinations: string;
  dateFrom: string; // YYYY-MM-DD
  dateTo: string;
  tripType: TripType;
  departureCity?: string;
  adults?: number;
  children?: number;
  /** Which of the customer's travellers are going. */
  travellerIds: string[];
  /** How the customer found Journeys Unlimited. */
  source: InquirySource;
  referredBy?: string;
  notes?: string;
  /**
   * Present when the trip was called off. `money` is what was said about the trip money then:
   * all refunded (set to 0, with what it was kept in `moneyBefore` so an undo puts it back), kept
   * as it was, or to be changed by hand.
   */
  cancelled?: { reason: string; at: Date; by: string; byName: string; money?: CancelMoney; moneyBefore?: TripMoney };
  supplierId?: string;
  /** The supplier's name when it was recorded, so it still reads right if the supplier is renamed. */
  supplierName?: string;
  /** The supplier's own booking reference, typed in. */
  supplierRef?: string;
  /** Revenue, supplier cost and commission, each with its AUD value. */
  money?: TripMoney;
  /** Quotes, invoices, tickets and the like. Never passports. */
  documents?: TripDocument[];
  /** The person looking after it. Absent means nobody. */
  ownerId?: string;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

export type CancelMoney = "refunded" | "kept" | "change";

/** In progress: started, not left yet. In transit: travelling. Travelled: back. */
export type TripStatus = "in_progress" | "in_transit" | "travelled" | "cancelled";

/** One line in the history of an inquiry or a trip (one of the two ids is set). Never edited or removed. */
export interface ActivityDoc {
  _id: string;
  inquiryId?: string;
  tripId?: string;
  customerId: string;
  at: Date;
  by: string;
  byName: string;
  kind: "created" | "stage" | "follow_up" | "note" | "edited" | "packages" | "supplier" | "version" | "handover" | "task";
  text: string;
  /** A note addressed to one person. It shows on their Follow-ups until they press Seen. */
  forId?: string;
  forName?: string;
  seenAt?: Date;
}

/**
 * Something for one person to do. It can belong to an inquiry, to a trip, to a customer, or to none
 * ("Call Travel Dilse about rates"). It is never deleted: it is open until ticked done.
 */
export interface TaskDoc {
  _id: string;
  text: string;
  /** Who is to do it. */
  forId: string;
  /** By when, YYYY-MM-DD in Sydney. */
  dueOn?: string;
  inquiryId?: string;
  tripId?: string;
  customerId?: string;
  status: "open" | "done";
  createdAt: Date;
  createdBy: string;
  createdByName: string;
  doneAt?: Date;
  doneBy?: string;
  doneByName?: string;
}

// ---------------------------------------------------------------- packages and suppliers

export type TripDocumentKind = "quote" | "invoice" | "receipt" | "ticket" | "itinerary" | "other";

export interface TripDocument {
  id: string;
  kind: TripDocumentKind;
  note?: string;
  file: StoredFile;
  byName: string;
}

/** A file kept in private storage. */
export interface StoredFile {
  /** Where it is in storage. Never shown; downloads go through a signed-in page. */
  key: string;
  /** A tidy name for the download. */
  name: string;
  type: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: string;
}

export interface PackageDay {
  title?: string;
  text: string;
}

/** A ready-made itinerary in the library. No prices. */
export interface PackageDoc {
  _id: string;
  name: string;
  destinations: string;
  nights?: number;
  /** A few lines a customer could read first. */
  summary?: string;
  /** Typed day by day. Empty when the package is only a file. */
  days: PackageDay[];
  file?: StoredFile;
  /** For staff only. */
  notes?: string;
  /** False: no longer offered, so hidden from the lists you pick from. */
  active: boolean;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

/** A partner agent or company that provides itineraries and prices. */
export interface SupplierDoc {
  _id: string;
  name: string;
  country?: string;
  /** The places they handle, in a few words. */
  covers?: string;
  contactName?: string;
  phone?: string;
  phoneKey?: string;
  email?: string;
  /** The currency they quote in, as a three-letter code: INR, LKR, IDR, USD. */
  currency?: string;
  notes?: string;
  /** False: no longer used, so hidden from the lists you pick from. */
  active: boolean;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

// ---------------------------------------------------------------- itinerary rounds

/** Something asked of a supplier for an inquiry, and what came back. */
export interface SupplierRequestDoc {
  _id: string;
  inquiryId: string;
  customerId: string;
  supplierId: string;
  /** The supplier's name as it was when asked. */
  supplierName: string;
  /** An itinerary to be worked out, or a price for the one the customer agreed to. */
  purpose: "itinerary" | "price";
  /** What was asked, in Pathik's words. */
  asked?: string;
  /** The day it was sent, YYYY-MM-DD in Sydney. */
  sentOn: string;
  status: "open" | "answered" | "cancelled";
  /**
   * True when their file was added without a request made through JU Customers first: it reads as
   * "sent" and "received", not "asked" and "answered".
   */
  unasked?: boolean;
  /** What their file is called, in a few words. */
  title?: string;
  /** The supplier's own reference for this itinerary or quote, so it is clear which document is meant. */
  ref?: string;
  /** The day their answer came back. */
  backOn?: string;
  /** Their itinerary or quote, as they sent it. */
  file?: StoredFile;
  /** What came back, in a line or two. */
  answerNote?: string;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

/**
 * One version made for the customer: the file Journeys Unlimited sends. Without prices it is an
 * itinerary; with prices it is a quote. Once sent it never changes; the next round is a new version.
 */
export interface VersionDoc {
  _id: string;
  inquiryId: string;
  customerId: string;
  /** 1, 2, 3 within the inquiry. */
  no: number;
  kind: "itinerary" | "quote";
  title: string;
  /** The Journeys Unlimited file. */
  file?: StoredFile;
  /** What is in this version, or what changed from the last one. Staff only. */
  note?: string;
  /** The supplier answer it was made from. */
  fromRequestId?: string;
  /** "replaced": it was with the customer, unanswered, when a newer version was sent. */
  status: "draft" | "sent" | "accepted" | "changes" | "replaced" | "discarded";
  sentOn?: string;
  answeredOn?: string;
  /** What the customer said: what to change, or a word with their yes. */
  answer?: string;
  /** A quote's prices. The currency is the one the customer pays in. Set before it is sent, fixed after. */
  currency?: string;
  /** The markup this quote was priced with. It starts from Settings and is kept here, so old quotes don't shift. */
  markupPct?: number;
  options?: QuoteOption[];
  /** The option the customer said yes to. */
  acceptedOptionId?: string;
  /**
   * Set when the version is marked as sent. The customer's private link is worked out from it and
   * a secret only the server holds, so the link itself is never stored (see customer-link.ts).
   */
  linkSalt?: string;
  /** The address the link was last emailed to from the CRM. */
  sentTo?: string;
  /** Who recorded the answer: a member of staff, or the customer on their link. */
  answeredBy?: "staff" | "customer";
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy?: string;
}

/**
 * One priced option on a quote (a hotel grade, say). The customer sees the name, the price per
 * person and the total. The supplier's amount and the exchange rate are for staff only.
 */
export interface QuoteOption {
  id: string;
  name: string;
  /** How many people the price is for. */
  people: number;
  /** Price per person in the quote's currency. */
  perPerson: number;
  /** The supplier's amount for the whole party, in costCurrency. */
  cost?: number;
  costCurrency?: string;
  /** How many of the supplier's currency for 1 of the quote's: "1 AUD = 58.2 INR" is 58.2. Absent when they are the same. */
  rate?: number;
}
