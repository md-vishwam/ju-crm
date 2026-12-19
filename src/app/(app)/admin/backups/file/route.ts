import { connection } from "next/server";
import { alert } from "@/lib/alerts";
import { requireUser } from "@/lib/auth";
import { readBackup } from "@/lib/backup";

/** Admin download of one backup file. */
export async function GET(req: Request) {
  await connection();
  await requireUser("admin");
  const name = new URL(req.url).searchParams.get("name") ?? "";
  let file: Buffer | null;
  try {
    file = await readBackup(name);
  } catch (e) {
    // File storage did not answer. Say so plainly, and tell whoever looks after the site.
    await alert("storage", "A backup could not be downloaded", [`Downloading ${name.slice(0, 80)} failed: ${(e as Error).message.slice(0, 300)}`]);
    return new Response("The backup can't be downloaded just now. Try again in a minute.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Length": String(file.length),
      "Content-Disposition": `attachment; filename="${name.split("/").pop()}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
