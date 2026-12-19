import "server-only";
import { mkdir, readFile as fsRead, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";

/**
 * Private files (supplier itineraries and quotes, package files). On Vercel they live in the project's private Blob store, the
 * same one the nightly backups use; nothing in it has a public link. When developing without a
 * store they are kept on disk under .data/files, so the screens can be tried end to end.
 * A production build run on a computer (npm run build, next start) does the same when FILES_ON_DISK=1.
 */
const blob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const onDisk = () => !blob() && (process.env.NODE_ENV !== "production" || process.env.FILES_ON_DISK === "1");
export const filesEnabled = () => blob() || onDisk();

const diskPath = (p: string) => {
  const root = path.join(process.cwd(), ".data", "files");
  const full = path.resolve(root, p);
  if (!full.startsWith(root + path.sep)) throw new Error("Bad file path.");
  return full;
};

export async function saveFile(p: string, data: Buffer, contentType: string): Promise<void> {
  if (blob()) {
    await put(p, data, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
    return;
  }
  if (!onDisk()) throw new Error("File storage is not set up.");
  await mkdir(path.dirname(diskPath(p)), { recursive: true });
  await writeFile(diskPath(p), data);
}

/** The file's bytes, or null when it is not there. Files here are small (documents up to 4 MB). */
export async function readFile(p: string): Promise<Buffer | null> {
  if (blob()) {
    const res = await get(p, { access: "private" });
    if (res?.statusCode !== 200) return null;
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  }
  if (!onDisk()) return null;
  try {
    return await fsRead(diskPath(p));
  } catch {
    return null;
  }
}

export async function deleteFile(p: string): Promise<void> {
  if (blob()) return del(p);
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
    return back === stamp ? null : "File storage gave back something different from what was saved.";
  } catch (e) {
    return `File storage failed: ${(e as Error).message.slice(0, 200)}`;
  }
}
