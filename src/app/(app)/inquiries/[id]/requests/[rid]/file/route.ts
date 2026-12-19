import { requireUser } from "@/lib/auth";
import { roundFile } from "@/lib/rounds";
import { sendStoredFile } from "@/lib/send-file";

/** Sends a supplier's file on an inquiry to a signed-in person. Files have no public address. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; rid: string }> }) {
  await requireUser();
  const { id, rid } = await params;
  return sendStoredFile(req, `a supplier's file on inquiry ${id}`, () => roundFile(id, "request", rid));
}
