import { requireUser } from "@/lib/auth";
import { opensInBrowser } from "@/lib/file-types";
import { packageFile } from "@/lib/packages";

/** Sends a package's file to a signed-in person. Files have no public address. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const found = await packageFile(id);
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
