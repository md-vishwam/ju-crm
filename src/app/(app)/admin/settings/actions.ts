"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { alert } from "@/lib/alerts";
import { requireUser } from "@/lib/auth";
import { readSettingsForm, saveSettings } from "@/lib/settings";

export async function saveSettingsAction(f: FormData) {
  const admin = await requireUser("admin");
  let note: string;
  try {
    const changes = await saveSettings(admin.uid, readSettingsForm(f));
    note = changes.length ? `Saved: ${changes.join(", ")}.` : "Saved. Nothing changed.";
  } catch (e) {
    if (e instanceof z.ZodError) redirect(`/admin/settings?error=${encodeURIComponent(`${e.issues[0]?.message ?? "Check the form"}.`)}`);
    throw e;
  }
  redirect(`/admin/settings?note=${encodeURIComponent(note)}`);
}

/** Sends one alert now, so an admin can see where alerts land. Unsaved changes on the page are not saved. */
export async function testAlertAction() {
  const admin = await requireUser("admin");
  const r = await alert("test", "Test alert", [`${admin.name} pressed "Send a test alert" in Settings.`, "Problem alerts will arrive like this one. Nothing is wrong."], { force: true });
  const note = r.status === "sent" ? `Test alert sent to ${r.to.join(", ")}. If it isn't in the inbox in a minute, check spam.` : `No test alert went out. ${r.reason ?? ""}`;
  redirect(`/admin/settings?${r.status === "sent" ? "note" : "error"}=${encodeURIComponent(note)}`);
}
