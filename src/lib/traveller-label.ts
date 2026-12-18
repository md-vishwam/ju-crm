import { ageNow } from "./inquiry-rules";
import type { Traveller } from "./types";

/** "Meera (Daughter), 8": a traveller in one short line. */
export function travellerLabel(t: Traveller, today: string): string {
  const age = ageNow(t, today);
  return `${t.name}${t.relation ? ` (${t.relation})` : ""}${age !== undefined ? `, ${age}` : ""}`;
}
