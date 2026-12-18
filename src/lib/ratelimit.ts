import "server-only";
import { headers } from "next/headers";
import { collections } from "./db";

/**
 * Fixed-window rate limits kept in MongoDB, so they hold across serverless instances.
 * Returns true when the call is allowed. Windows expire on their own (TTL index on resetAt).
 */
export async function allow(bucket: string, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = new Date();
  const fresh = new Date(now.getTime() + windowSeconds * 1000);
  const expired = { $lt: [{ $ifNull: ["$resetAt", new Date(0)] }, now] };
  const { rateLimits } = await collections();
  const doc = await rateLimits.findOneAndUpdate(
    { _id: `${bucket}:${key.toLowerCase().slice(0, 200)}` },
    [
      {
        $set: {
          count: { $cond: [expired, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }] },
          resetAt: { $cond: [expired, fresh, "$resetAt"] },
        },
      },
    ],
    { upsert: true, returnDocument: "after" },
  );
  return (doc?.count ?? 1) <= limit;
}

/** The caller's IP as Vercel reports it. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

/** All limits must pass. Each call still counts, so hammering one key does not reset another. */
export async function allowAll(checks: [bucket: string, key: string, limit: number, windowSeconds: number][]): Promise<boolean> {
  const results = await Promise.all(checks.map((c) => allow(...c)));
  return results.every(Boolean);
}
