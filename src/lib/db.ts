import { attachDatabasePool } from "@vercel/functions";
import { type ClientSession, MongoClient, type Collection, type Db } from "mongodb";
import type { ActivityDoc, CustomerDoc, InquiryDoc, OutboxDoc, PackageDoc, RateLimitDoc, SettingsDoc, SupplierDoc, SupplierRequestDoc, TaskDoc, TokenDoc, TripDoc, UserDoc, VersionDoc } from "./types";

/**
 * One MongoDB client per process. The connection string comes from MONGODB_URI
 * and is never sent to the browser. Used by the app and by the scripts.
 */
const globalForMongo = globalThis as unknown as { _jucrmMongo?: Promise<MongoClient> };

export function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error("MONGODB_URI is not set. Put it in crm.env.local (see .env.example).");
  if (!globalForMongo._jucrmMongo) {
    // Short idle and selection times: Vercel suspends idle functions, and a connection left open across a
    // suspension can hang. attachDatabasePool closes idle connections before the function suspends.
    const client = new MongoClient(uri, { appName: "ju-crm", maxPoolSize: 10, compressors: ["zlib"], maxIdleTimeMS: 5000, serverSelectionTimeoutMS: 10000 });
    attachDatabasePool(client);
    globalForMongo._jucrmMongo = client.connect().catch((e) => {
      // Don't keep a failed client: the next request starts a fresh one.
      globalForMongo._jucrmMongo = undefined;
      throw e;
    });
  }
  return globalForMongo._jucrmMongo;
}

/**
 * Runs several writes as one: either all of them are saved or none is. Pass `{ session }` to every
 * read and write inside. The function can run more than once if the database asks for a retry, so
 * it must make its records afresh each time and do nothing outside the database.
 */
export async function allOrNothing<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const client = await getClient();
  return client.withSession((session) => session.withTransaction(() => fn(session)));
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(dbName());
}

export async function collections() {
  const db = await getDb();
  const c = <T extends { _id: string }>(name: string): Collection<T> => db.collection<T>(name);
  return {
    db,
    users: c<UserDoc>("users"),
    settings: c<SettingsDoc>("settings"),
    counters: c<{ _id: string; seq: number }>("counters"),
    tokens: c<TokenDoc>("tokens"),
    rateLimits: c<RateLimitDoc>("rate_limits"),
    outbox: c<OutboxDoc>("outbox"),
    customers: c<CustomerDoc>("customers"),
    inquiries: c<InquiryDoc>("inquiries"),
    trips: c<TripDoc>("trips"),
    activity: c<ActivityDoc>("activity"),
    packages: c<PackageDoc>("packages"),
    suppliers: c<SupplierDoc>("suppliers"),
    supplierRequests: c<SupplierRequestDoc>("supplier_requests"),
    versions: c<VersionDoc>("versions"),
    tasks: c<TaskDoc>("tasks"),
  };
}

/** The database name, with stray spaces from pasted settings removed. */
export const dbName = () => process.env.MONGODB_DB?.trim() || "jucrm";
