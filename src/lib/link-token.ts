import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { VersionDoc } from "./types";

/**
 * The secret part of a customer's link. It is worked out from the version's id, a random salt kept
 * on the version, and SESSION_SECRET, which only the server holds. So the link is never stored:
 * the database, or a backup of it, is not enough to make one. Staff can be shown the same link
 * again at any time, and a customer who was emailed it keeps a link that works.
 */
const secret = () => {
  const s = process.env.SESSION_SECRET?.trim();
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  return s;
};

export function linkToken(v: Pick<VersionDoc, "_id" | "linkSalt">): string | null {
  if (!v.linkSalt) return null;
  return createHmac("sha256", secret()).update(`ju-crm customer link v1|${v._id}|${v.linkSalt}`).digest("base64url");
}

/** What a token looks like: 43 letters, digits, dashes and underscores. */
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Compares two tokens without giving away, by how long it takes, how much of one was right. */
export function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The address of a version's link on this site, without the site's own address in front. */
export function linkPath(v: Pick<VersionDoc, "_id" | "linkSalt">): string | null {
  const token = linkToken(v);
  return token ? `/c/${v._id}/${token}` : null;
}
