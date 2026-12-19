import "server-only";
import { randomBytes } from "node:crypto";
import { alert } from "./alerts";
import { CrmError } from "./customers";
import { fileSizeText, MAX_FILE_BYTES, safeFileName, sniffFileType } from "./file-types";
import { filesEnabled, saveFile } from "./files";
import type { Session } from "./session";
import type { StoredFile } from "./types";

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
