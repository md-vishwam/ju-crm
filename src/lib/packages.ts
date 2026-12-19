import "server-only";
import { randomBytes } from "node:crypto";
import type { Filter } from "mongodb";
import { z } from "zod";
import { alert } from "./alerts";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { fileSizeText, MAX_FILE_BYTES, safeFileName, sniffFileType } from "./file-types";
import { deleteFile, filesEnabled, readFile, saveFile } from "./files";
import { tidyDays } from "./package-rules";
import type { Session } from "./session";
import type { PackageDoc, StoredFile } from "./types";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const MAX_DAYS = 60;

export const PackageInput = z.object({
  name: z.string().trim().min(2, "Give the package a name.").max(120),
  destinations: z.string().trim().min(2, "Say which places it covers.").max(200),
  nights: z.preprocess(blank, z.coerce.number("Nights is a number.").int("Nights is a whole number.").min(0).max(90, "Nights can be 90 at most.").optional()),
  summary: z.preprocess(blank, z.string().trim().max(600, "Keep the summary under 600 characters.").optional()),
  dayTitles: z.array(z.string().max(120, "Keep each day's heading under 120 characters.")).max(MAX_DAYS, `A package can have up to ${MAX_DAYS} days.`),
  dayTexts: z.array(z.string().max(4000, "Keep each day under 4,000 characters.")).max(MAX_DAYS, `A package can have up to ${MAX_DAYS} days.`),
  notes: z.preprocess(blank, z.string().trim().max(2000).optional()),
});
export type PackageInput = z.infer<typeof PackageInput>;

/** Checks an uploaded file and puts it in private storage. The type comes from the file's own bytes. */
export async function storeUpload(user: Session, folder: string, file: File): Promise<StoredFile> {
  if (!filesEnabled()) throw new CrmError("Files can't be added here yet: file storage is not connected to the live site.");
  if (file.size > MAX_FILE_BYTES) throw new CrmError(`${file.name} is ${fileSizeText(file.size)}. The limit is 4 MB.`);
  const data = Buffer.from(await file.arrayBuffer());
  const type = sniffFileType(data);
  if (!type) throw new CrmError("That file can't be used. Upload a PDF, a Word file (.docx) or a picture (JPG, PNG, WebP).");
  const name = safeFileName(file.name, type);
  // The random part means a replaced file never reuses an address.
  const key = `${folder}/${randomBytes(6).toString("hex")}-${name}`;
  try {
    await saveFile(key, data, type);
  } catch (e) {
    // Storage being down must not lose what was typed: say so on the form, and tell whoever looks after the site.
    await alert("storage", "A file could not be saved", [`Saving ${name} (${fileSizeText(data.length)}) failed: ${(e as Error).message.slice(0, 300)}`]);
    throw new CrmError("The file could not be saved just now. Try again in a minute, or save without the file.");
  }
  return { key, name, type, size: data.length, uploadedAt: new Date(), uploadedBy: user.uid };
}

/** A real file from a form field, or nothing when none was chosen. */
export const uploaded = (v: FormDataEntryValue | null): File | undefined => (v instanceof File && v.size > 0 ? v : undefined);

const fieldsOf = (input: PackageInput) => ({
  name: input.name,
  destinations: input.destinations,
  nights: input.nights,
  summary: input.summary,
  days: tidyDays(input.dayTitles, input.dayTexts),
  notes: input.notes,
});

export async function createPackage(user: Session, input: PackageInput, file?: File): Promise<string> {
  const { packages } = await collections();
  const id = newId();
  const now = new Date();
  const stored = file ? await storeUpload(user, `packages/${id}`, file) : undefined;
  const doc: PackageDoc = { _id: id, ...fieldsOf(input), file: stored, active: true, createdAt: now, createdBy: user.uid, updatedAt: now };
  // Blank fields are left out of the record (the driver would otherwise store them as null).
  await packages.insertOne(doc, { ignoreUndefined: true });
  return id;
}

/**
 * Replaces the details with what the form says now: a blank field clears what was there.
 * A new file replaces the old one; `removeFile` takes the file away.
 */
export async function updatePackage(user: Session, id: string, input: PackageInput, opts: { file?: File; removeFile?: boolean; active: boolean }): Promise<void> {
  const { packages } = await collections();
  const before = await packages.findOne({ _id: id });
  if (!before) throw new CrmError("Package not found.");
  const stored = opts.file ? await storeUpload(user, `packages/${id}`, opts.file) : undefined;
  const set: Record<string, unknown> = { active: opts.active, updatedAt: new Date(), updatedBy: user.uid };
  const unset: Record<string, ""> = {};
  for (const [k, v] of Object.entries(fieldsOf(input))) {
    if (v === undefined) unset[k] = "";
    else set[k] = v;
  }
  if (stored) set.file = stored;
  else if (opts.removeFile) unset.file = "";
  await packages.updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  // Only once the record points at the new file (or at none) is the old one removed from storage.
  if (before.file && (stored || opts.removeFile)) await deleteFile(before.file.key).catch(() => {});
}

export async function loadPackage(id: string): Promise<PackageDoc | null> {
  if (!/^[0-9a-f]{24}$/.test(id)) return null;
  const { packages } = await collections();
  return packages.findOne({ _id: id });
}

/** The package's file, ready to send to a signed-in browser. */
export async function packageFile(id: string): Promise<{ file: StoredFile; data: Buffer } | null> {
  const p = await loadPackage(id);
  if (!p?.file) return null;
  const data = await readFile(p.file.key);
  return data ? { file: p.file, data } : null;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Packages by name. The search matches the name or the places. */
export async function listPackages(opts: { q?: string; activeOnly?: boolean } = {}): Promise<PackageDoc[]> {
  const { packages } = await collections();
  const q = (opts.q ?? "").trim().slice(0, 80);
  const filter: Filter<PackageDoc> = opts.activeOnly ? { active: true } : {};
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [{ name: rx }, { destinations: rx }];
  }
  return packages.find(filter).collation({ locale: "en", strength: 2 }).sort({ active: -1, name: 1 }).limit(500).toArray();
}
