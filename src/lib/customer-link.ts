import "server-only";
import { CrmError } from "./customers";
import { collections } from "./db";
import { appUrl, sendEmail } from "./email";
import { customerAnswerEmail } from "./email-templates";
import { readFile } from "./files";
import { formatDay, sydneyDay } from "./inquiry-rules";
import { linkLastDay, linkState, type LinkState } from "./link-rules";
import { linkPath, linkToken, sameToken, TOKEN } from "./link-token";
import { optionLine } from "./quote-rules";
import { versionName } from "./round-rules";
import { CustomerAnswerInput, recordCustomerAnswer } from "./rounds";
import type { StoredFile, VersionDoc } from "./types";

/**
 * The customer's side of a version: the page behind their private link, the file on it, and their
 * answer. Nothing here needs a sign-in; holding the link is the permission. Anything that is not a
 * live link (a wrong address, a version never sent, one past its last day) gets the same answer,
 * so the page gives nothing away.
 */

/** For staff: the link to pass on, and the last day it works. Null until the version is sent. */
export async function staffLink(v: Pick<VersionDoc, "_id" | "linkSalt" | "sentOn" | "status">): Promise<{ url: string; lastDay: string; live: boolean } | null> {
  const path = linkPath(v);
  if (!path || !v.sentOn) return null;
  return { url: `${await appUrl()}${path}`, lastDay: formatDay(linkLastDay(v.sentOn)), live: linkState(v, sydneyDay(new Date())) === "open" };
}

export interface OpenedLink {
  version: VersionDoc;
  state: Exclude<LinkState, "gone">;
  customerName: string;
  /** The last day it works, written out. */
  lastDay: string;
}

export async function openLink(versionId: string, token: string): Promise<OpenedLink | null> {
  if (!/^[0-9a-f]{24}$/.test(versionId) || !TOKEN.test(token)) return null;
  const { versions, customers } = await collections();
  const version = await versions.findOne({ _id: versionId });
  const expected = version ? linkToken(version) : null;
  if (!version || !expected || !sameToken(expected, token)) return null;
  const state = linkState(version, sydneyDay(new Date()));
  if (state === "gone") return null;
  const customer = await customers.findOne({ _id: version.customerId }, { projection: { name: 1 } });
  return { version, state, customerName: customer?.name ?? "", lastDay: formatDay(linkLastDay(version.sentOn!)) };
}

/** The version's file for whoever holds the link, while the version is waiting or was accepted. */
export async function linkFile(versionId: string, token: string): Promise<{ file: StoredFile; data: Buffer } | null> {
  const link = await openLink(versionId, token);
  if (!link || (link.state !== "open" && link.state !== "accepted") || !link.version.file) return null;
  const data = await readFile(link.version.file.key);
  return data ? { file: link.version.file, data } : null;
}

const GONE = "This link is not valid any more. Please contact Journeys Unlimited.";

/**
 * Records the customer's own answer from their link: the same step as staff recording it, written
 * in the history as theirs. Staff are emailed. The messages here are worded for the customer.
 */
export async function answerByLink(versionId: string, token: string, raw: { answer: string; optionId: string; text: string }): Promise<"accepted" | "changes"> {
  const link = await openLink(versionId, token);
  if (!link) throw new CrmError(GONE);
  if (link.state !== "open") throw new CrmError("This has already been answered.");
  const text = raw.text.trim();
  if (raw.answer !== "accepted" && raw.answer !== "changes") throw new CrmError("Please choose to accept or to ask for changes.");
  if (text.length > 2000) throw new CrmError("Please keep your note under 2,000 characters.");
  if (raw.answer === "changes" && !text) throw new CrmError("Please tell us what you would like changed.");
  const options = link.version.options ?? [];
  if (raw.answer === "accepted" && options.length > 1 && !options.some((o) => o.id === raw.optionId)) throw new CrmError("Please choose one of the options.");
  const today = sydneyDay(new Date());
  const input = CustomerAnswerInput.parse({ answer: raw.answer, text, on: today, optionId: raw.optionId });
  const who = link.customerName || "The customer";
  let result: Awaited<ReturnType<typeof recordCustomerAnswer>>;
  try {
    result = await recordCustomerAnswer({ uid: "customer", name: `${who} (on their link)` }, link.version.inquiryId, versionId, input, today, "customer");
  } catch (e) {
    // The inquiry was closed, or someone answered a moment ago. Staff wording would mean nothing to a customer.
    if (e instanceof CrmError) throw new CrmError("This can't be answered here any more. Please contact Journeys Unlimited.");
    throw e;
  }
  // Tell staff. A notice that fails to send must never undo or hide the customer's answer.
  try {
    // The person looking after the inquiry hears about it; with nobody (or someone who left), everyone does.
    const { users, inquiries } = await collections();
    const active = await users.find({ status: "active" }, { projection: { name: 1, email: 1 } }).toArray();
    const ownerId = (await inquiries.findOne({ _id: link.version.inquiryId }, { projection: { ownerId: 1 } }))?.ownerId;
    const owner = active.find((u) => u._id === ownerId);
    const staff = owner ? [owner] : active;
    const url = `${await appUrl()}/inquiries/${link.version.inquiryId}#versions`;
    const name = versionName(link.version);
    const detail = result.accepted ? (result.option ? `${result.option.name}: ${optionLine(result.option, link.version.currency ?? "AUD")}${text ? `. They added: ${text}` : ""}` : text ? `They added: ${text}` : undefined) : `They want: ${text}`;
    for (const person of staff) {
      const mail = customerAnswerEmail({ staffName: person.name, customer: who, what: result.accepted ? `accepted ${name}` : `asked for changes to ${name}`, title: link.version.title, detail, url });
      await sendEmail({ kind: "customer_answer", to: person.email, ...mail });
    }
  } catch (e) {
    console.error("[customer link] could not tell staff about an answer:", (e as Error).message);
  }
  return result.accepted ? "accepted" : "changes";
}
