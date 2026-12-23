import "server-only";
import { CrmError, newId } from "./customers";
import { collections } from "./db";
import { deleteFile, readFile } from "./files";
import { DOC_KIND, readSupplierRef } from "./trip-ref-rules";
import type { Session } from "./session";
import type { StoredFile, TripDocument, TripDocumentKind } from "./types";
import { storeUpload } from "./uploads";

/** A trip's documents (quotes, invoices, tickets...) and the supplier's booking reference. */

const ID = /^[0-9a-f]{24}$/;

async function log(user: Session, i: { _id: string; customerId: string }, text: string) {
  const { activity } = await collections();
  await activity.insertOne({ _id: newId(), inquiryId: i._id, customerId: i.customerId, at: new Date(), by: user.uid, byName: user.name, kind: "edited", text });
}

export async function addTripDocument(user: Session, inquiryId: string, kind: TripDocumentKind, note: string | undefined, file: File | undefined): Promise<TripDocument> {
  if (!file) throw new CrmError("Choose a file to add.");
  if (!DOC_KIND[kind]) throw new CrmError("Choose what kind of document it is.");
  if (note && note.length > 200) throw new CrmError("Keep the note under 200 characters.");
  const { inquiries } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { customerId: 1, documents: 1 } });
  if (!i) throw new CrmError("Trip not found.");
  if ((i.documents?.length ?? 0) >= 50) throw new CrmError("This trip already has 50 documents. Delete one first.");
  const id = newId();
  const stored = await storeUpload(user, `inquiries/${inquiryId}/documents/${id}`, file);
  const doc: TripDocument = { id, kind, ...(note ? { note } : {}), file: stored, byName: user.name };
  await inquiries.updateOne({ _id: inquiryId }, { $push: { documents: doc }, $set: { updatedAt: new Date(), updatedBy: user.uid } });
  await log(user, i, `Document added: ${DOC_KIND[kind]}, ${stored.name}${note ? ` (${note})` : ""}.`);
  return doc;
}

/** Admins only (checked by the caller). The file is removed from storage too. */
export async function removeTripDocument(user: Session, inquiryId: string, docId: string): Promise<void> {
  const { inquiries } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { customerId: 1, documents: 1 } });
  const doc = i?.documents?.find((d) => d.id === docId);
  if (!i || !doc) throw new CrmError("That document is not on this trip any more.");
  await inquiries.updateOne({ _id: inquiryId }, { $pull: { documents: { id: docId } }, $set: { updatedAt: new Date(), updatedBy: user.uid } });
  await deleteFile(doc.file.key).catch(() => {});
  await log(user, i, `Document deleted: ${DOC_KIND[doc.kind]}, ${doc.file.name}.`);
}

export async function setSupplierRef(user: Session, inquiryId: string, raw: string): Promise<void> {
  let ref: string | undefined;
  try {
    ref = readSupplierRef(raw);
  } catch (e) {
    throw new CrmError((e as Error).message);
  }
  const { inquiries } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { customerId: 1, supplierRef: 1 } });
  if (!i) throw new CrmError("Trip not found.");
  if ((i.supplierRef ?? "") === (ref ?? "")) return;
  const now = new Date();
  await inquiries.updateOne({ _id: inquiryId }, ref ? { $set: { supplierRef: ref, updatedAt: now, updatedBy: user.uid } } : { $unset: { supplierRef: "" }, $set: { updatedAt: now, updatedBy: user.uid } });
  await log(user, i, ref ? `Supplier's reference: ${ref}.` : "Supplier's reference removed.");
}

export async function tripDocumentFile(inquiryId: string, docId: string): Promise<{ file: StoredFile; data: Buffer } | null> {
  if (!ID.test(inquiryId) || !ID.test(docId)) return null;
  const { inquiries } = await collections();
  const i = await inquiries.findOne({ _id: inquiryId }, { projection: { documents: 1 } });
  const doc = i?.documents?.find((d) => d.id === docId);
  if (!doc) return null;
  const data = await readFile(doc.file.key);
  return data ? { file: doc.file, data } : null;
}
