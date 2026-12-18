/**
 * Checks on uploaded files. The type is judged from the file's first bytes, because what the
 * browser claims (and what the file is called) can't be trusted.
 */

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const FILE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp";

export type FileType = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";

/** The file's real type from its first bytes. Null: not accepted. */
export function sniffFileType(b: Uint8Array): FileType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, k) => b[i + k] === x);
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp"; // RIFF....WEBP
  return null;
}

const EXT = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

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
