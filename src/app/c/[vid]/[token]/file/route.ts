import { linkFile } from "@/lib/customer-link";
import { sendStoredFile } from "@/lib/send-file";

/** The file on a customer's private link. The link is the permission; it is checked on every request. */
export async function GET(req: Request, { params }: { params: Promise<{ vid: string; token: string }> }) {
  const { vid, token } = await params;
  return sendStoredFile(req, "the file on a customer's link", () => linkFile(vid, token));
}
