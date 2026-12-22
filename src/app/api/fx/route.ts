import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { ecbRate } from "@/lib/fx";
import { sydneyDay } from "@/lib/inquiry-rules";

/** The bank's rate for a currency on a day, for the trip money boxes. Signed-in people only. */
export async function GET(req: Request) {
  await connection();
  await requireUser();
  const q = new URL(req.url).searchParams;
  const found = await ecbRate(q.get("currency") ?? "", q.get("date") ?? "", sydneyDay(new Date()));
  return Response.json(found ?? { rate: null }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
