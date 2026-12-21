import { z } from "zod";
import { collections } from "./db";
import { typedNumber } from "./quote-rules";
import type { SettingsDoc } from "./types";

/** The one settings record. Made by `npm run db:setup`; an empty one is assumed until then. */
export async function getSettings(): Promise<SettingsDoc> {
  const { settings } = await collections();
  return (await settings.findOne({ _id: "settings" })) ?? { _id: "settings" };
}

export const SettingsInput = z.object({
  alertEmails: z.array(z.email("One of the alert addresses is not an email address")).max(5, "At most 5 alert addresses"),
  /** NaN stands for something typed that is not a number, so it is refused with this message. */
  markupPct: z.number("The usual markup is a percentage, like 12 or 12.5").min(0).max(500, "The usual markup is a percentage, like 12 or 12.5").optional(),
  websiteOwnerId: z.string().regex(/^[0-9a-f]{24}$/, "Choose who looks after website inquiries.").optional(),
});
export type SettingsInput = z.infer<typeof SettingsInput>;

/** Reads the settings form. */
export function readSettingsForm(f: FormData): SettingsInput {
  const raw = f.get("alertEmails");
  const markup = f.get("markupPct");
  const owner = f.get("websiteOwnerId");
  return SettingsInput.parse({
    websiteOwnerId: typeof owner === "string" && owner ? owner : undefined,
    markupPct: typedNumber(typeof markup === "string" ? markup.replace("%", "") : ""),
    alertEmails: (typeof raw === "string" ? raw : "")
      .split(/[,;\s]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  });
}

/** Lists what changed, for the confirmation note. */
export function describeChanges(before: SettingsDoc, after: SettingsInput): string[] {
  const out: string[] = [];
  if ((before.alertEmails ?? []).join(",") !== after.alertEmails.join(",")) out.push("who gets problem alerts");
  if ((before.markupPct ?? null) !== (after.markupPct ?? null)) out.push("the usual markup");
  if ((before.websiteOwnerId ?? null) !== (after.websiteOwnerId ?? null)) out.push("who looks after website inquiries");
  return out;
}

export async function saveSettings(adminId: string, input: SettingsInput): Promise<string[]> {
  const { settings } = await collections();
  const before = (await settings.findOne({ _id: "settings" })) ?? { _id: "settings" as const };
  const changes = describeChanges(before, input);
  const set: Partial<SettingsDoc> = { alertEmails: input.alertEmails, updatedAt: new Date(), updatedBy: adminId };
  const unset: Record<string, ""> = {};
  // Emptied ones are removed, not saved as nothing.
  if (input.markupPct === undefined) unset.markupPct = "";
  else set.markupPct = input.markupPct;
  if (input.websiteOwnerId === undefined) unset.websiteOwnerId = "";
  else set.websiteOwnerId = input.websiteOwnerId;
  await settings.updateOne({ _id: "settings" }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
  return changes;
}
