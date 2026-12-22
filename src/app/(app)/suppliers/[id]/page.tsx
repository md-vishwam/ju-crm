import { notFound } from "next/navigation";
import { saveSupplierAction } from "../actions";
import { PendingButton } from "@/components/pending-button";
import { SupplierFields } from "@/components/supplier-fields";
import { Notes, one, sydney } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { normalisePhone, whatsappLink } from "@/lib/contact";
import { loadSupplier } from "@/lib/suppliers";

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const s = await loadSupplier(id);
  if (!s) notFound();
  const phone = s.phoneKey && s.phone ? { key: s.phoneKey, display: s.phone } : s.phone ? normalisePhone(s.phone) : null;
  const wa = phone ? whatsappLink(phone) : null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <PageHeader
        back={{ href: "/suppliers", label: "Suppliers" }}
        title={s.name}
        badge={!s.active && <span className="pill bg-slate-200 text-slate-700">No longer used</span>}
        about={
          <>
            Added {sydney(s.createdAt, false)}
            {wa && (
              <>
                {" · "}
                <a href={wa} target="_blank" rel="noreferrer" className="text-gold-ink underline">
                  Open WhatsApp
                </a>
              </>
            )}
            {s.email && (
              <>
                {" · "}
                <a href={`mailto:${s.email}`} className="text-gold-ink underline">
                  Email
                </a>
              </>
            )}
          </>
        }
      />
      <Notes note={one(sp.note)} error={one(sp.error)} />

      <form action={saveSupplierAction} className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
        <input type="hidden" name="id" value={s._id} />
        <SupplierFields s={s} />
        <label className="flex flex-col gap-1 text-sm font-medium sm:max-w-xs">
          Still used?
          <select className="field" name="active" defaultValue={s.active ? "yes" : "no"}>
            <option value="yes">Yes</option>
            <option value="no">No longer used (hidden from pick lists)</option>
          </select>
        </label>
        <div>
          <PendingButton pendingLabel="Saving…">Save supplier</PendingButton>
        </div>
      </form>
    </div>
  );
}
