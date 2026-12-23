import "./env";
import { collections, getClient } from "../src/lib/db";

async function main() {
  const c = await collections();
  await c.users.createIndex({ email: 1 }, { unique: true });
  // Expired links and rate-limit windows delete themselves.
  await c.tokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await c.tokens.createIndex({ userId: 1, type: 1 });
  await c.rateLimits.createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 });
  await c.outbox.createIndex({ createdAt: -1 });
  // The outbox is a 90-day audit record: the database deletes older entries by itself.
  await c.outbox.createIndex({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600, name: "outbox_keep_90_days" });
  // Customers are matched on phone and email; neither is unique, because families share them.
  await c.customers.createIndex({ phoneKey: 1 }, { sparse: true });
  await c.customers.createIndex({ email: 1 }, { sparse: true });
  await c.customers.createIndex({ updatedAt: -1 });
  await c.inquiries.createIndex({ inquiryNo: 1 }, { unique: true });
  await c.inquiries.createIndex({ customerId: 1, createdAt: -1 });
  await c.inquiries.createIndex({ stage: 1, followUpOn: 1 });
  await c.inquiries.createIndex({ updatedAt: -1 });
  await c.activity.createIndex({ inquiryId: 1, at: -1 });
  // Trips: numbered JU-2026-001, listed by customer and by when they leave.
  await c.trips.createIndex({ tripNo: 1 }, { unique: true });
  await c.trips.createIndex({ customerId: 1, dateFrom: -1 });
  await c.trips.createIndex({ dateFrom: -1 });
  await c.trips.createIndex({ inquiryId: 1 }, { sparse: true });
  await c.activity.createIndex({ tripId: 1, at: -1 }, { sparse: true });
  await c.packages.createIndex({ active: -1, name: 1 });
  await c.suppliers.createIndex({ active: -1, name: 1 });
  await c.supplierRequests.createIndex({ inquiryId: 1, createdAt: 1 });
  // Version numbers run 1, 2, 3 within an inquiry; two people adding at once can't both get the same one.
  await c.versions.createIndex({ inquiryId: 1, no: 1 }, { unique: true });
  // Team: each person's inquiries, their tasks, and notes addressed to them.
  await c.inquiries.createIndex({ ownerId: 1, stage: 1 });
  await c.tasks.createIndex({ forId: 1, status: 1, dueOn: 1 });
  await c.tasks.createIndex({ createdBy: 1, status: 1 });
  await c.tasks.createIndex({ inquiryId: 1, status: 1 });
  await c.tasks.createIndex({ tripId: 1, status: 1 });
  await c.tasks.createIndex({ customerId: 1, status: 1 });
  await c.activity.createIndex({ forId: 1, seenAt: 1 }, { sparse: true });

  for (const [name, col] of Object.entries({ users: c.users, tokens: c.tokens, rate_limits: c.rateLimits, outbox: c.outbox, customers: c.customers, inquiries: c.inquiries, trips: c.trips, activity: c.activity, packages: c.packages, supplier_requests: c.supplierRequests, versions: c.versions, suppliers: c.suppliers, tasks: c.tasks })) {
    console.log(name.padEnd(12), (await col.indexes()).map((i) => i.name).join(", "));
  }
  await (await getClient()).close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
