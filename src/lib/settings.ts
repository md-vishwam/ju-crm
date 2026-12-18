import { z } from "zod";
import { collections } from "./db";
import type { SettingsDoc } from "./types";

/** The one settings record. Made by `npm run db:setup`; an empty one is assumed until then. */
export async function getSettings(): Promise<SettingsDoc> {
  const { settings } = await collections();
  return (await settings.findOne({ _id: "settings" })) ?? { _id: "settings" };
}

export const SettingsInput = z.object({
  alertEmails: z.array(z.email("One of the alert addresses is not an email address")).max(5, "At most 5 alert addresses"),
});
export type SettingsInput = z.infer<typeof SettingsInput>;

/** Reads the settings form. */
export function readSettingsForm(f: FormData): SettingsInput {
  const raw = f.get("alertEmails");
  return SettingsInput.parse({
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
  return out;
}

export async function saveSettings(adminId: string, input: SettingsInput): Promise<string[]> {
  const { settings } = await collections();
  const before = (await settings.findOne({ _id: "settings" })) ?? { _id: "settings" as const };
  const changes = describeChanges(before, input);
  await settings.updateOne({ _id: "settings" }, { $set: { alertEmails: input.alertEmails, updatedAt: new Date(), updatedBy: adminId } }, { upsert: true });
  return changes;
}
