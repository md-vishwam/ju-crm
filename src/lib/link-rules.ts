import { addDays, daysBetween } from "./inquiry-rules";
import type { VersionDoc } from "./types";

/**
 * The private link a customer gets for one version. No database or secrets here, so it can be tested.
 *
 * A link exists once the version is marked as sent, and works for 30 days from the day it was sent.
 * While the version waits for an answer the customer can accept it or ask for changes. After that
 * the same link only says what happened.
 */
export const LINK_DAYS = 30;

/** The last day the link works, YYYY-MM-DD in Sydney. */
export const linkLastDay = (sentOn: string) => addDays(sentOn, LINK_DAYS);

export type LinkState =
  /** Waiting for the customer: they can accept or ask for changes. */
  | "open"
  /** They said yes. The page says so and still shows the file. */
  | "accepted"
  /** They asked for changes. The page says a new version is coming. */
  | "changes"
  /** A newer version was sent before they answered. */
  | "replaced"
  /** Never sent, discarded, or past its last day. Shown the same as a link that never existed. */
  | "gone";

export function linkState(v: Pick<VersionDoc, "status" | "sentOn" | "linkSalt">, today: string): LinkState {
  if (!v.sentOn || !v.linkSalt) return "gone";
  if (daysBetween(today, linkLastDay(v.sentOn)) < 0) return "gone";
  if (v.status === "sent") return "open";
  if (v.status === "accepted" || v.status === "changes" || v.status === "replaced") return v.status;
  return "gone";
}

/** What a customer calls it: "quote" or "itinerary". */
export const customerWord = (kind: VersionDoc["kind"]) => (kind === "quote" ? "quote" : "itinerary");

/** The message that opens in WhatsApp with the customer's private link, ready for staff to send. It says what the email says. */
export const whatsappMessage = (o: { firstName: string; word: "quote" | "itinerary"; title: string; url: string; lastDay: string }) =>
  `Hi ${o.firstName || "there"}, your ${o.word} from Journeys Unlimited for ${o.title} is ready to look at:\n${o.url}\nOn the page you can open it, then accept it or tell us what you would like changed. The link is private to you and works until ${o.lastDay}.`;

/** A first name to greet someone by, from the name on their record. */
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  // "Mr", "Mrs", "Dr" and the like are not first names; with one of those, use the whole name.
  return /^(mr|mrs|ms|miss|dr|prof|shri|smt)\.?$/i.test(first) ? name.trim() : first;
}
