import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { alert } from "@/lib/alerts";
import { backupsEnabled, runBackup } from "@/lib/backup";
import { storageSelfTest } from "@/lib/files";
import { sydneyDay } from "@/lib/inquiry-rules";
import { moveEndedTrips } from "@/lib/ended-trips";

// Reading every collection and uploading it takes a few seconds; leave room.
export const maxDuration = 60;

const authorised = (req: Request) => {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
};

/** Vercel Cron, once a night: move booked trips that have ended to Travelled, back up the database, check file storage, alert on anything wrong. */
export async function GET(req: Request) {
  await connection();
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });

  const problems: string[] = [];
  let tripsMoved = 0;
  try {
    tripsMoved = await moveEndedTrips(sydneyDay(new Date()));
  } catch (e) {
    problems.push(`Moving ended trips to Travelled failed: ${(e as Error).message.slice(0, 300)}`);
  }
  let backup: Awaited<ReturnType<typeof runBackup>> | null = null;
  if (!backupsEnabled()) problems.push("Backups are not set up: the R2 bucket settings are missing (R2_BUCKET_URL, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY).");
  else
    try {
      backup = await runBackup();
    } catch (e) {
      problems.push(`The nightly backup failed: ${(e as Error).message.slice(0, 300)}`);
    }

  // Uploaded files live in the same bucket: check a file can be saved, read and removed.
  if (backupsEnabled()) {
    const storage = await storageSelfTest();
    if (storage) problems.push(storage);
  }

  if (problems.length) await alert("nightly", "The nightly check found a problem", problems);
  return Response.json({ ok: problems.length === 0, tripsMoved, backup, problems });
}
