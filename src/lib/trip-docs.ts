import "server-only";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { deleteFile, readFile } from "./files";
import type { Session } from "./session";
import { DOC_KIND } from "./trip-ref-rules";
import type { StoredFile, TripDocument, TripDocumentKind } from "./types";
import { storeUpload } from "./uploads";

/** A trip's documents: quotes, invoices, receipts, tickets. All staff can see and add them; admins delete. */

const ID = /^[0-9a-f]{24}$/;

async function log(user: Session, t: { _id: string; customerId: string }, text: string) {
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), tripId: t._id, customerId: t.customerId, at: new Date(), by: user.uid, byName: user.name, kind: "edited", text });
}

export async function addTripDocument(user: Session, tripId: string, kind: TripDocumentKind, note: string | undefined, file: File | undefined): Promise<TripDocument> {
  if (!file) throw new CrmError("Choose a file to add.");
  if (!DOC_KIND[kind]) throw new CrmError("Choose what kind of document it is.");
  if (note && note.length > 200) throw new CrmError("Keep the note under 200 characters.");
  const { trips } = await collections();
  const t = await trips.findOne({ _id: tripId }, { projection: { customerId: 1, documents: 1 } });
  if (!t) throw new CrmError("Trip not found.");
  if ((t.documents?.length ?? 0) >= 50) throw new CrmError("This trip already has 50 documents. Delete one first.");
  const id = newId();
  const stored = await storeUpload(user, `trips/${tripId}/documents/${id}`, file);
  const doc: TripDocument = { id, kind, ...(note ? { note } : {}), file: stored, byName: user.name };
  await trips.updateOne({ _id: tripId }, { $push: { documents: doc }, $set: { updatedAt: new Date(), updatedBy: user.uid } });
  await log(user, t, `Document added: ${DOC_KIND[kind]}, ${stored.name}${note ? ` (${note})` : ""}.`);
  return doc;
}

/** Admins only (checked by the caller). The file is removed from storage too. */
export async function removeTripDocument(user: Session, tripId: string, docId: string): Promise<void> {
  const { trips } = await collections();
  const t = await trips.findOne({ _id: tripId }, { projection: { customerId: 1, documents: 1 } });
  const doc = t?.documents?.find((d) => d.id === docId);
  if (!t || !doc) throw new CrmError("That document is not on this trip any more.");
  await trips.updateOne({ _id: tripId }, { $pull: { documents: { id: docId } }, $set: { updatedAt: new Date(), updatedBy: user.uid } });
  await deleteFile(doc.file.key).catch(() => {});
  await log(user, t, `Document deleted: ${DOC_KIND[doc.kind]}, ${doc.file.name}.`);
}

export async function tripDocumentFile(tripId: string, docId: string): Promise<{ file: StoredFile; data: Buffer } | null> {
  if (!ID.test(tripId) || !ID.test(docId)) return null;
  const { trips } = await collections();
  const t = await trips.findOne({ _id: tripId }, { projection: { documents: 1 } });
  const doc = t?.documents?.find((d) => d.id === docId);
  if (!doc) return null;
  const data = await readFile(doc.file.key);
  return data ? { file: doc.file, data } : null;
}
