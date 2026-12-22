import "server-only";
import { daysBetween, isDay } from "./inquiry-rules";

/**
 * Exchange rates from the European Central Bank, through Frankfurter (https://frankfurter.dev):
 * free, no key. A rate is "how many of the currency make 1 AUD" on a day. The bank publishes on
 * working days, so a weekend gives the Friday before; the day the rate is for comes back with it.
 * Rates are kept in memory, since a past day's rate never changes.
 */

const kept = new Map<string, { rate: number; date: string }>();

export async function ecbRate(currency: string, day: string, today: string): Promise<{ rate: number; date: string } | null> {
  const cur = currency.toUpperCase();
  if (cur === "AUD") return { rate: 1, date: day };
  if (!/^[A-Z]{3}$/.test(cur) || !isDay(day)) return null;
  // A day still to come has no rate yet: use the latest.
  const when = daysBetween(today, day) >= 0 ? "latest" : day;
  const key = `${when}:${cur}`;
  const hit = kept.get(key);
  if (hit && when !== "latest") return hit;
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${when}?base=AUD&symbols=${cur}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { date?: string; rates?: Record<string, number> };
    const rate = json.rates?.[cur];
    if (typeof rate !== "number" || !(rate > 0) || !json.date) return null;
    const found = { rate, date: json.date };
    kept.set(key, found);
    return found;
  } catch {
    return null;
  }
}
