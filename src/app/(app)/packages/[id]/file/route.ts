import { alert } from "@/lib/alerts";
import { requireUser } from "@/lib/auth";
import { opensInBrowser } from "@/lib/file-types";
import { packageFile } from "@/lib/packages";

/** Sends a package's file to a signed-in person. Files have no public address. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  let found: Awaited<ReturnType<typeof packageFile>>;
  try {
    found = await packageFile(id);
  } catch (e) {
    // File storage did not answer. Say so plainly, and tell whoever looks after the site.
    await alert("storage", "A file could not be opened", [`Opening the file of package ${id} failed: ${(e as Error).message.slice(0, 300)}`]);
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
