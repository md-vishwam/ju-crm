import { requireUser } from "@/lib/auth";
import { roundFile } from "@/lib/rounds";
import { sendStoredFile } from "@/lib/send-file";

/** Sends a version's file on an inquiry to a signed-in person. Files have no public address. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; vid: string }> }) {
  await requireUser();
  const { id, vid } = await params;
  return sendStoredFile(req, `a version's file on inquiry ${id}`, () => roundFile(id, "version", vid));
}
