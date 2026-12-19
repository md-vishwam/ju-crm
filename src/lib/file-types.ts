/**
 * Checks on uploaded files. The type is judged from the file's own bytes, because what the
 * browser claims (and what the file is called) can't be trusted.
 */

export const MAX_FILE_BYTES = 4 * 1024 * 1024;

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const FILE_ACCEPT = `application/pdf,${DOCX},image/jpeg,image/png,image/webp,.pdf,.docx,.jpg,.jpeg,.png,.webp`;

export type FileType = "application/pdf" | typeof DOCX | "image/jpeg" | "image/png" | "image/webp";

const hasText = (b: Uint8Array, text: string) => {
  const want = [...text].map((c) => c.charCodeAt(0));
  outer: for (let i = 0; i <= b.length - want.length; i++) {
    for (let k = 0; k < want.length; k++) if (b[i + k] !== want[k]) continue outer;
    return true;
  }
  return false;
};

/** The file's real type from its bytes. Null: not accepted. */
export function sniffFileType(b: Uint8Array): FileType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, k) => b[i + k] === x);
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp"; // RIFF....WEBP
  // A Word file is a zip that holds word/document.xml. Other zips (and old .doc files) are refused.
  if (at(0, 0x50, 0x4b, 0x03, 0x04) && hasText(b, "word/document.xml")) return DOCX;
  return null;
}

const EXT: Record<FileType, string> = { "application/pdf": "pdf", [DOCX]: "docx", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Opened in the browser when it is safe to (PDFs and pictures); everything else is downloaded. */
export const opensInBrowser = (type: string) => type === "application/pdf" || type.startsWith("image/");

export const FILE_KIND: Record<string, string> = { "application/pdf": "PDF", [DOCX]: "Word", "image/jpeg": "Picture", "image/png": "Picture", "image/webp": "Picture" };

/** A tidy file name for storage and download: letters, digits, dots, dashes; the extension matches the real type. */
export function safeFileName(name: string, type: FileType): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/\.[A-Za-z0-9]{1,5}$/, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 60) || "document";
  return `${base}.${EXT[type]}`;
}

export const fileSizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
