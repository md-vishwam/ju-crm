/** People's names: kept as a first and a last name, shown together. */

/** "Asha Patel" → ["Asha", "Patel"]; "Mary Ann Smith" → ["Mary Ann", "Smith"]; "Asha" → ["Asha", undefined]. */
export function splitName(full: string): [string, string | undefined] {
  const t = full.trim().replace(/\s+/g, " ");
  const at = t.lastIndexOf(" ");
  return at === -1 ? [t, undefined] : [t.slice(0, at), t.slice(at + 1)];
}

/** "Asha" + "Patel" → "Asha Patel". */
export const fullName = (first: string, last?: string) => [first.trim(), last?.trim()].filter(Boolean).join(" ");

/** First and last name of someone on file, from the stored parts or, for older records, the full name. */
export function nameParts(c: { name: string; firstName?: string; lastName?: string }): [string, string | undefined] {
  return c.firstName ? [c.firstName, c.lastName] : splitName(c.name);
}
