"use client";

import { useState } from "react";

/**
 * The first part of "Add a version": where it came from. Our own work, a supplier's answer already
 * recorded, or a supplier whose file is in hand now. For that last one it asks for their file and
 * the day it came back, which are saved as that supplier's answer along with the version.
 */
export function FromSupplier({ answered, suppliers, today, filesEnabled, fileInputClass, accept }: {
  answered: { id: string; label: string }[];
  suppliers: { id: string; name: string }[];
  today: string;
  filesEnabled: boolean;
  fileInputClass: string;
  accept: string;
}) {
  const [from, setFrom] = useState("");
  const supplier = from.startsWith("supplier:") ? suppliers.find((s) => s.id === from.slice("supplier:".length)) : undefined;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="font-display text-lg text-navy">1. From the supplier (optional)</legend>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
        Who it came from
        <select className="field" name="from" value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="">Our own work: nothing from a supplier</option>
          {answered.length > 0 && (
            <optgroup label="An answer already recorded">
              {answered.map((r) => (
                <option key={r.id} value={`request:${r.id}`}>
                  {r.label}
                </option>
              ))}
            </optgroup>
          )}
          {suppliers.length > 0 && (
            <optgroup label="A supplier's file you have now">
              {suppliers.map((s) => (
                <option key={s.id} value={`supplier:${s.id}`}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {suppliers.length === 0 && answered.length === 0 && <span className="text-xs font-normal text-muted">To record a supplier&apos;s file here, add the supplier under Suppliers first.</span>}
      </label>
      {supplier && (
        <>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
            {filesEnabled ? (
              <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
                The file {supplier.name} sent
                <input className={fileInputClass} type="file" name="supplierFile" accept={accept} />
                <span className="text-xs font-normal text-muted">A PDF, a Word file (.docx) or a picture, up to 4 MB. Leave it empty if they only sent a message.</span>
              </label>
            ) : (
              <p className="text-xs text-muted">Files can&apos;t be added here yet: file storage is not connected to the live site.</p>
            )}
            <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
              The day it came back
              <input className="field" type="date" name="supplierBackOn" defaultValue={today} max={today} required />
            </label>
          </div>
          <p className="text-xs text-muted">
            It is kept as {supplier.name}&apos;s answer in the Suppliers box above, so it is recorded once. The customer never sees it.
          </p>
        </>
      )}
    </fieldset>
  );
}
