/**
 * Phone numbers and emails, tidied so the same person is recognised however their details were typed.
 * The "key" is what two records are compared on; the "display" is what staff see.
 */

export interface Phone {
  /** Digits only, with the country code when it can be told. Two phones with the same key are the same phone. */
  key: string;
  display: string;
}

const group = (s: string, sizes: number[]) => {
  const out: string[] = [];
  let i = 0;
  for (const n of sizes) {
    if (i >= s.length) break;
    out.push(s.slice(i, i + n));
    i += n;
  }
  if (i < s.length) out.push(s.slice(i));
  return out.join(" ");
};

/** How numbers are usually written in the countries JU deals with most: country code, then groups of digits. */
const GROUPS: [code: string, digits: number, sizes: number[]][] = [
  ["91", 10, [5, 5]], // India
  ["94", 9, [2, 3, 4]], // Sri Lanka
  ["65", 8, [4, 4]], // Singapore
  ["62", 0, [3, 4, 4]], // Indonesia (lengths vary)
  ["60", 0, [2, 4, 4]], // Malaysia (lengths vary)
  ["66", 9, [2, 3, 4]], // Thailand
  ["971", 9, [2, 3, 4]], // UAE
  ["64", 0, [2, 3, 4]], // New Zealand (lengths vary)
  ["44", 10, [4, 6]], // UK
  ["1", 10, [3, 3, 4]], // USA and Canada
];

const overseas = (d: string) => {
  const g = GROUPS.find(([code, digits]) => d.startsWith(code) && (digits === 0 || d.length === code.length + digits));
  return g ? `+${g[0]} ${group(d.slice(g[0].length), g[2])}` : `+${d}`;
};

/** Null when there is no usable number (fewer than 6 digits). Australian numbers get +61; others are kept as typed. */
export function normalisePhone(raw: string): Phone | null {
  const plus = raw.trim().startsWith("+");
  let d = raw.replace(/\D/g, "");
  if (d.length < 6 || d.length > 15) return null;
  let international = plus;
  // 0011 is how you dial out of Australia; 00 is the same from most other countries.
  if (!plus && d.startsWith("0011")) [d, international] = [d.slice(4), true];
  else if (!plus && d.startsWith("00")) [d, international] = [d.slice(2), true];
  // Australian numbers typed the local way: 04xx xxx xxx, or (02) xxxx xxxx.
  if (!international && /^0[2-478]\d{8}$/.test(d)) [d, international] = ["61" + d.slice(1), true];
  // Typed with the country code but no plus sign.
  if (!international && /^61[2-478]\d{8}$/.test(d)) international = true;
  if (d.length < 6) return null;
  if (international && /^61\d{9}$/.test(d)) {
    const rest = d.slice(2);
    return { key: d, display: `+61 ${rest.startsWith("4") ? group(rest, [3, 3, 3]) : group(rest, [1, 4, 4])}` };
  }
  return { key: d, display: international ? overseas(d) : group(d, [5, 5]) };
}

export const normaliseEmail = (raw: string) => raw.trim().toLowerCase();

/** A link that opens a WhatsApp chat with this phone. Only for numbers with a known country code. */
export const whatsappLink = (p: { key: string; display: string }, text?: string) => (p.display.startsWith("+") ? `https://wa.me/${p.key}${text ? `?text=${encodeURIComponent(text)}` : ""}` : null);
