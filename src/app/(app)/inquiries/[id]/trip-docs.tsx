import {
  addTripDocumentAction,
  removeTripDocumentAction,
  supplierRefAction,
} from "../actions";
import { PendingButton } from "@/components/pending-button";
import {
  FILE_ACCEPT,
  FILE_KIND,
  fileSizeText,
  opensInBrowser,
} from "@/lib/file-types";
import { DOC_KIND, DOC_KINDS } from "@/lib/trip-ref-rules";
import type { InquiryDoc } from "@/lib/types";

const FILE_INPUT =
  "field file:mr-3 file:rounded-md file:border-0 file:bg-navy/10 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-navy";
const sydney = (d: Date) =>
  new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);

/** The trip's references and its documents: quotes, invoices, tickets. Anyone can add; admins delete. */
export function TripDocsBox({
  i,
  isAdmin,
  filesOn,
}: {
  i: InquiryDoc;
  isAdmin: boolean;
  filesOn: boolean;
}) {
  const docs = [...(i.documents ?? [])].sort(
    (a, b) => b.file.uploadedAt.getTime() - a.file.uploadedAt.getTime(),
  );
  return (
    <section
      id="documents"
      className="scroll-mt-4 rounded-2xl border border-line bg-card p-5"
    >
      <h2 className="font-display text-xl text-navy">
        References and documents
      </h2>
      <dl className="mt-3 flex flex-col gap-2 text-sm">
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">JU trip number</dt>
          <dd className="font-semibold">
            {i.tripNo ?? "Given once the trip is booked (Approved)"}
          </dd>
        </div>
      </dl>
      <form
        action={supplierRefAction}
        className="mt-3 flex flex-wrap items-end gap-2"
      >
        <input type="hidden" name="id" value={i._id} />
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">
          Supplier&apos;s reference
          <input
            className="field"
            name="supplierRef"
            maxLength={60}
            defaultValue={i.supplierRef ?? ""}
            placeholder="Their booking number"
          />
        </label>
        <PendingButton className="btn-line" pendingLabel="Saving…">
          Save
        </PendingButton>
      </form>

      <h3 className="mt-5 text-sm font-semibold text-navy">Documents</h3>
      {docs.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          None yet. Add the quote, invoice, receipts or tickets for this trip.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-line text-sm">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-col gap-1 py-2">
              <div className="flex items-start gap-2">
                <span className="pill shrink-0 bg-navy/10 text-navy">
                  {DOC_KIND[d.kind]}
                </span>
                <a
                  className="min-w-0 break-all font-semibold text-navy underline"
                  href={`/inquiries/${i._id}/documents/${d.id}/file`}
                  {...(opensInBrowser(d.file.type)
                    ? { target: "_blank", rel: "noopener" }
                    : {})}
                >
                  {d.file.name}
                </a>
              </div>
              <span className="text-xs text-muted">
                {FILE_KIND[d.file.type] ?? "File"}, {fileSizeText(d.file.size)}{" "}
                · {d.byName}, {sydney(d.file.uploadedAt)}
              </span>
              {d.note && <span className="text-xs text-muted">{d.note}</span>}
              {isAdmin && (
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-red-800 underline">
                    Delete
                  </summary>
                  <form
                    action={removeTripDocumentAction}
                    className="mt-1 flex flex-wrap items-center gap-2"
                  >
                    <input type="hidden" name="id" value={i._id} />
                    <input type="hidden" name="docId" value={d.id} />
                    <span>
                      Delete it for good? It can&apos;t be brought back.
                    </span>
                    <PendingButton
                      className="btn-line"
                      pendingLabel="Deleting…"
                    >
                      Delete for good
                    </PendingButton>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-navy">
          Add a document
        </summary>
        {filesOn ? (
          <form
            action={addTripDocumentAction}
            className="mt-3 flex flex-col gap-3"
          >
            <input type="hidden" name="id" value={i._id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm font-medium">
                What it is
                <select className="field" name="kind" defaultValue="invoice">
                  {DOC_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {DOC_KIND[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Note (optional)
                <input
                  className="field"
                  name="note"
                  maxLength={200}
                  placeholder="Like: balance invoice from Travel Dilse"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium">
              File
              <input
                className={FILE_INPUT}
                type="file"
                name="file"
                accept={FILE_ACCEPT}
                required
              />
              <span className="text-xs font-normal text-muted">
                A PDF, a Word file (.docx) or a picture, up to 4 MB. Don&apos;t
                add passports here.
              </span>
            </label>
            <div>
              <PendingButton className="btn" pendingLabel="Adding…">
                Add document
              </PendingButton>
            </div>
          </form>
        ) : (
          <p className="mt-2 text-xs text-muted">
            Files can&apos;t be added here yet: file storage is not connected to
            the live site.
          </p>
        )}
      </details>
    </section>
  );
}
