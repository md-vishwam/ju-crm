"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { alert } from "@/lib/alerts";
import { backupsEnabled, runBackup } from "@/lib/backup";

export async function backupNowAction() {
  await requireUser("admin");
  if (!backupsEnabled()) redirect(`/admin/backups?error=${encodeURIComponent("Backups are not set up on this server.")}`);
  let note: string;
  try {
    const b = await runBackup();
    note = `Backed up ${Object.values(b.counts).reduce((a, n) => a + n, 0).toLocaleString("en-AU")} records (${Math.max(1, Math.round(b.bytes / 1024))} KB).`;
  } catch (e) {
    await alert("backup", "A backup failed", [`Started from Admin › Backups: ${(e as Error).message.slice(0, 300)}`]);
    redirect(`/admin/backups?error=${encodeURIComponent("The backup failed. Try again in a minute.")}`);
  }
  redirect(`/admin/backups?note=${encodeURIComponent(note!)}`);
}
