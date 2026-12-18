/** Reads the SEED_STAFF setting: "Name <email>, Name <email>" into pairs. Used by `npm run db:seed`. */
export function parseStaff(raw: string): { name: string; email: string }[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>$/.exec(s);
      if (!m || !m[1].trim()) throw new Error(`SEED_STAFF: can't read "${s}". Write each person as Name <email>.`);
      return { name: m[1].trim(), email: m[2].toLowerCase() };
    });
}
