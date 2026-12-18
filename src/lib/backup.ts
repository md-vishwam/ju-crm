import "server-only";
import { get, list, put } from "@vercel/blob";
import { dumpDatabase } from "./backup-dump";

/**
 * Nightly backup of the business data: every collection except rate-limit counters and one-time
 * tokens. Written as gzipped Extended JSON, so dates and
 * ids survive a restore (npm run db:restore). Kept 35 days in a private Vercel Blob store.
 */
const PREFIX = "backups/";
const KEEP_DAYS = 35;

export const backupsEnabled = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export interface BackupResult {
  name: string;
  bytes: number;
  counts: Record<string, number>;
}

/** Takes a backup and stores it. Same-day runs replace that day's file. */
export async function runBackup(now = new Date()): Promise<BackupResult> {
  const { data, counts } = await dumpDatabase();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
  const name = `${PREFIX}ju-crm-${day}.json.gz`;
  await put(name, data, { access: "private", allowOverwrite: true, contentType: "application/gzip", ttlDays: KEEP_DAYS });
  return { name, bytes: data.length, counts };
}

export interface BackupFile {
  name: string;
  bytes: number;
  uploadedAt: Date;
}

/** Recent backups, newest first. */
export async function listBackups(): Promise<BackupFile[]> {
  if (!backupsEnabled()) return [];
  const { blobs } = await list({ prefix: PREFIX, limit: 100 });
  return blobs
    .map((b) => ({ name: b.pathname, bytes: b.size, uploadedAt: new Date(b.uploadedAt) }))
    .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}

/** A stored backup, for an admin to download. */
export async function readBackup(name: string) {
  if (!name.startsWith(PREFIX) || name.includes("..")) return null;
  const res = await get(name, { access: "private" });
  return res?.statusCode === 200 ? res : null;
}
