import { requireUser } from "@/lib/auth";
import { sendStoredFile } from "@/lib/send-file";
import { tripDocumentFile } from "@/lib/trip-docs";

/** Sends one of a trip's documents to a signed-in person. Files have no public address. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; did: string }> }) {
  await requireUser();
  const { id, did } = await params;
  return sendStoredFile(req, `a document on trip ${id}`, () => tripDocumentFile(id, did));
}
