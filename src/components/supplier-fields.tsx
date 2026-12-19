import { COMMON_CURRENCIES } from "@/lib/suppliers";
import type { SupplierDoc } from "@/lib/types";

/** The supplier form's fields, for adding and for editing. */
export function SupplierFields({ s }: { s?: SupplierDoc }) {
  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-3">
        Name
        <input className="field" name="name" defaultValue={s?.name} required minLength={2} maxLength={120} autoComplete="off" placeholder="Kerala Travel Partners" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-3">
        Country
        <input className="field" name="country" defaultValue={s?.country} maxLength={80} autoComplete="off" placeholder="India" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-4">
        Places they cover
        <input className="field" name="covers" defaultValue={s?.covers} maxLength={200} autoComplete="off" placeholder="Kerala, Tamil Nadu, Goa" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-2">
        Currency they quote in
        <input className="field uppercase" name="currency" defaultValue={s?.currency} maxLength={3} list="currencies" autoComplete="off" placeholder="INR" />
        <datalist id="currencies">
          {COMMON_CURRENCIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-2">
        Contact person
        <input className="field" name="contactName" defaultValue={s?.contactName} maxLength={120} autoComplete="off" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-2">
        Phone
        <input className="field" name="phone" defaultValue={s?.phone} maxLength={40} inputMode="tel" autoComplete="off" placeholder="+91 98765 43210" />
        <span className="text-xs font-normal text-muted">With the country code, so WhatsApp opens.</span>
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-2">
        Email
        <input className="field" type="email" name="email" defaultValue={s?.email} maxLength={200} autoComplete="off" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium sm:col-span-6">
        Notes
        <textarea className="field min-h-20" name="notes" defaultValue={s?.notes} maxLength={2000} placeholder="Quick on hotels, slow on transfers. Needs 50% up front." />
      </label>
    </div>
  );
}
