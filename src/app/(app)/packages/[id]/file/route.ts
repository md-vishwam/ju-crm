import { requireUser } from "@/lib/auth";
import { packageFile } from "@/lib/packages";
import { sendStoredFile } from "@/lib/send-file";

/** Sends a package's file to a signed-in person. Files have no public address. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  return sendStoredFile(req, `the file of package ${id}`, () => packageFile(id));
}
