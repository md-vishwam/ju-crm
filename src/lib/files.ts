import "server-only";
import { mkdir, readFile as fsRead, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { r2Delete, r2Enabled, r2Get, r2Put } from "./r2";
import { safeKey } from "./r2-address";

/**
 * Private files (supplier itineraries and quotes, package files). They live in a private Cloudflare R2
 * bucket, the same one the nightly backups use; nothing in it has a public address (see r2.ts).
 * When developing with no bucket set they are kept on disk under .data/files, so the screens can be
 * tried end to end. A production build run on a computer (npm run build, next start) does the same
 * when FILES_ON_DISK=1.
 */
const onDisk = () => !r2Enabled() && (process.env.NODE_ENV !== "production" || process.env.FILES_ON_DISK === "1");
export const filesEnabled = () => r2Enabled() || onDisk();

/** Where files go on this server, for the health check. */
export const storageKind = (): "r2" | "this computer" | "off" => (r2Enabled() ? "r2" : onDisk() ? "this computer" : "off");

const diskPath = (p: string) => {
  const root = path.join(process.cwd(), ".data", "files");
  const full = path.resolve(root, safeKey(p));
  if (!full.startsWith(root + path.sep)) throw new Error("Bad file path.");
  return full;
};

export async function saveFile(p: string, data: Buffer, contentType: string): Promise<void> {
  if (r2Enabled()) return r2Put(p, data, contentType);
  if (!onDisk()) throw new Error("File storage is not set up.");
  await mkdir(path.dirname(diskPath(p)), { recursive: true });
  await writeFile(diskPath(p), data);
}

/** The file's bytes, or null when it is not there. Files here are small (documents up to 4 MB). */
export async function readFile(p: string): Promise<Buffer | null> {
  if (r2Enabled()) return r2Get(p);
  if (!onDisk()) return null;
  try {
    return await fsRead(diskPath(p));
  } catch {
    return null;
  }
}

export async function deleteFile(p: string): Promise<void> {
  if (r2Enabled()) return r2Delete(p);
  if (onDisk()) await rm(diskPath(p), { force: true });
}

/** Writes, reads back and removes a small file: proves storage works (run by the nightly check). */
export async function storageSelfTest(): Promise<string | null> {
  if (!filesEnabled()) return "File storage is not set up.";
  const p = "health/selftest.txt";
  const stamp = `ok ${new Date().toISOString()}`;
  try {
    await saveFile(p, Buffer.from(stamp), "text/plain");
    const back = (await readFile(p))?.toString();
    await deleteFile(p);
    if (back !== stamp) return "File storage gave back something different from what was saved.";
    return (await readFile(p)) === null ? null : "File storage kept a file that was removed.";
  } catch (e) {
    return `File storage failed: ${(e as Error).message.slice(0, 200)}`;
  }
}
