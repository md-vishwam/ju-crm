import { daysBetween } from "./inquiry-rules";

/** How nightly backups are named and how long they are kept. No network here, so it can be tested. */
export const BACKUP_PREFIX = "backups/";
export const KEEP_DAYS = 35;

const NAME = /^backups\/ju-crm-(\d{4}-\d{2}-\d{2})\.json\.gz$/;

/** `day` is a Sydney calendar day, YYYY-MM-DD. One file a day: a second run replaces the first. */
export const backupName = (day: string) => `${BACKUP_PREFIX}ju-crm-${day}.json.gz`;

export const isBackupName = (name: string) => NAME.test(name);

/** The day in a backup's name, or null for anything that is not one of ours. */
export const backupDay = (name: string) => NAME.exec(name)?.[1] ?? null;

/** Backups older than the keeping time, judged by the day in their name. Other files are never listed. */
export function expiredBackups(names: string[], today: string, keepDays = KEEP_DAYS): string[] {
  return names.filter((name) => {
    const day = backupDay(name);
    return day !== null && daysBetween(day, today) > keepDays;
  });
}
