/**
 * The sums behind packages. No database here, so everything can be unit tested.
 */
import type { PackageDay, PackageDoc } from "./types";

const SMALL = new Set(["and", "the", "with", "for", "from", "tour", "trip", "test", "via", "plus"]);

/** The place names in a line of text, lower case: "Kerala & Goa (7 nights)" gives kerala, goa. */
export const placeWords = (text: string) =>
  [...new Set(text.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 3 && !SMALL.has(w)))];

/** True when a package and an inquiry name a place in common. */
export function sharesPlace(packageDestinations: string, inquiryDestinations: string): boolean {
  const wanted = new Set(placeWords(inquiryDestinations));
  return placeWords(packageDestinations).some((w) => wanted.has(w));
}

/** Packages for an inquiry: the ones that share a place first, then the rest, each by name. */
export function sortForInquiry<T extends Pick<PackageDoc, "name" | "destinations">>(packages: T[], inquiryDestinations: string): { pkg: T; match: boolean }[] {
  return packages
    .map((pkg) => ({ pkg, match: sharesPlace(`${pkg.destinations} ${pkg.name}`, inquiryDestinations) }))
    .sort((a, b) => Number(b.match) - Number(a.match) || a.pkg.name.localeCompare(b.pkg.name));
}

/** The days typed into the form, with empty ones dropped. */
export function tidyDays(titles: string[], texts: string[]): PackageDay[] {
  const out: PackageDay[] = [];
  for (let i = 0; i < Math.max(titles.length, texts.length); i++) {
    const title = (titles[i] ?? "").trim();
    const text = (texts[i] ?? "").trim();
    if (!title && !text) continue;
    out.push(title ? { title, text } : { text });
  }
  return out;
}

/** "7 nights", "1 night", or nothing when not known. */
export const nightsText = (n: number | undefined) => (n === undefined ? "" : `${n} night${n === 1 ? "" : "s"}`);

/** What a package holds, in a few words: "5 days typed, PDF". */
export function contentsText(p: Pick<PackageDoc, "days" | "file">, fileKind: (type: string) => string): string {
  const bits = [p.days.length ? `${p.days.length} day${p.days.length === 1 ? "" : "s"} typed` : "", p.file ? fileKind(p.file.type) : ""].filter(Boolean);
  return bits.join(", ") || "Nothing in it yet";
}
