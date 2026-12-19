import "server-only";
import { dumpDatabase } from "./backup-dump";
import { BACKUP_PREFIX, backupName, expiredBackups, isBackupName, KEEP_DAYS } from "./backup-rules";
import { sydneyDay } from "./inquiry-rules";
import { r2Delete, r2Enabled, r2Get, r2List, r2Put } from "./r2";

/**
 * Nightly backup of the business data: every collection except rate-limit counters and one-time
 * tokens. Written as gzipped Extended JSON, so dates and ids survive a restore (npm run db:restore).
 * Kept 35 days in the private R2 bucket, under backups/. Each run removes the ones past that age.
 */
export const backupsEnabled = () => r2Enabled();

export interface BackupResult {
  name: string;
  bytes: number;
  counts: Record<string, number>;
  /** Old backups removed by this run. */
  removed: number;
}

/** Takes a backup and stores it. Same-day runs replace that day's file. */
export async function runBackup(now = new Date()): Promise<BackupResult> {
  const { data, counts } = await dumpDatabase();
  const today = sydneyDay(now);
  const name = backupName(today);
  await r2Put(name, data, "application/gzip");
  // Tidying comes second and must never fail the backup that was just taken.
  let removed = 0;
  try {
    const old = expiredBackups((await r2List(BACKUP_PREFIX)).map((o) => o.key), today, KEEP_DAYS);
    for (const key of old) {
      await r2Delete(key);
      removed++;
    }
  } catch (e) {
    console.error("[backup] could not remove old backups:", (e as Error).message);
  }
  return { name, bytes: data.length, counts, removed };
}

export interface BackupFile {
  name: string;
  bytes: number;
  uploadedAt: Date;
}

/** Recent backups, newest first. */
export async function listBackups(): Promise<BackupFile[]> {
  if (!backupsEnabled()) return [];
  return (await r2List(BACKUP_PREFIX))
    .filter((o) => isBackupName(o.key))
    .map((o) => ({ name: o.key, bytes: o.size, uploadedAt: o.lastModified }))
    .sort((a, b) => b.name.localeCompare(a.name))
    .slice(0, 100);
}

/** A stored backup's bytes, for an admin to download. Only our own backup names are looked up. */
export async function readBackup(name: string): Promise<Buffer | null> {
  if (!backupsEnabled() || !isBackupName(name)) return null;
  return r2Get(name);
}
