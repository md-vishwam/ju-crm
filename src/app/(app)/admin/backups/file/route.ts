import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { readBackup } from "@/lib/backup";

/** Admin download of one backup file. */
export async function GET(req: Request) {
  await connection();
  await requireUser("admin");
  const name = new URL(req.url).searchParams.get("name") ?? "";
  const file = await readBackup(name);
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
