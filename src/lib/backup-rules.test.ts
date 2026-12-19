import { describe, expect, it } from "vitest";
import { backupDay, backupName, expiredBackups, isBackupName } from "./backup-rules";

describe("backup names", () => {
  it("one name per Sydney day", () => {
    expect(backupName("2026-12-19")).toBe("backups/ju-crm-2026-12-19.json.gz");
    expect(backupDay("backups/ju-crm-2026-12-19.json.gz")).toBe("2026-12-19");
  });
  it("only our own backup files count as backups", () => {
    expect(isBackupName("backups/ju-crm-2026-12-19.json.gz")).toBe(true);
    for (const other of ["backups/../packages/x.pdf", "packages/ju-crm-2026-12-19.json.gz", "backups/ju-crm-2026-12-19.json.gz/x", "backups/ju-crm-latest.json.gz", "backups/notes.txt", ""]) expect(isBackupName(other), other).toBe(false);
  });
});

describe("expiredBackups", () => {
  const names = ["backups/ju-crm-2026-11-13.json.gz", "backups/ju-crm-2026-11-14.json.gz", "backups/ju-crm-2026-11-15.json.gz", "backups/ju-crm-2026-12-19.json.gz", "backups/notes.txt", "backups/ju-crm-2020-01-01.txt"];
  it("lists backups older than 35 days and nothing else", () => {
    // 14 Nov to 19 Dec is exactly 35 days: kept. 13 Nov is 36 days: removed.
    expect(expiredBackups(names, "2026-12-19")).toEqual(["backups/ju-crm-2026-11-13.json.gz"]);
  });
  it("keeps everything when nothing is old enough", () => {
    expect(expiredBackups(names, "2026-11-20")).toEqual([]);
  });
  it("a shorter keeping time removes more", () => {
    expect(expiredBackups(names, "2026-12-19", 7)).toEqual(["backups/ju-crm-2026-11-13.json.gz", "backups/ju-crm-2026-11-14.json.gz", "backups/ju-crm-2026-11-15.json.gz"]);
  });
});
