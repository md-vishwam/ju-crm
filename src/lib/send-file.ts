import "server-only";
import { alert } from "./alerts";
import { opensInBrowser } from "./file-types";
import type { StoredFile } from "./types";

/**
 * Sends a stored file to the person asking, who the route has already checked is signed in. Files
 * have no public address: this is the only way out. PDFs and pictures open in the browser unless
 * ?download is in the address; everything else is always downloaded.
 */
export async function sendStoredFile(req: Request, what: string, find: () => Promise<{ file: StoredFile; data: Buffer } | null>): Promise<Response> {
  let found: { file: StoredFile; data: Buffer } | null;
  try {
    found = await find();
  } catch (e) {
    // File storage did not answer. Say so plainly, and tell whoever looks after the site.
    await alert("storage", "A file could not be opened", [`Opening ${what} failed: ${(e as Error).message.slice(0, 300)}`]);
    return new Response("The file can't be opened just now. Try again in a minute.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  if (!found) return new Response("That file is not there.", { status: 404 });
  const download = new URL(req.url).searchParams.has("download") || !opensInBrowser(found.file.type);
  return new Response(new Uint8Array(found.data), {
    headers: {
      "Content-Type": found.file.type,
      "Content-Length": String(found.data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${found.file.name}"`,
      // The browser must treat the file as exactly this type, and never keep a copy.
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
