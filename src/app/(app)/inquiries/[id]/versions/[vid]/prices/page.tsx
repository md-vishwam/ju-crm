import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PricesForm, type PriceRow } from "@/components/prices-form";
import { Notes, one } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isOpen } from "@/lib/inquiry-rules";
import { versionName } from "@/lib/round-rules";
import { loadVersion } from "@/lib/rounds";
import { getSettings } from "@/lib/settings";

/** Where the prices on a quote are set, before it is sent. */
export default async function PricesPage({ params, searchParams }: { params: Promise<{ id: string; vid: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const { id, vid } = await params;
  const sp = await searchParams;
  const found = await loadVersion(id, vid);
  if (!found || found.version.kind !== "quote") notFound();
  const { inquiry, version } = found;
  const back = `/inquiries/${id}`;
  // A sent quote keeps its prices: the inquiry page shows them.
  if (version.status !== "draft") redirect(`${back}?error=${encodeURIComponent("This quote's prices are fixed. Add a new version to change them.")}#versions`);
  if (!isOpen(inquiry.stage)) redirect(`${back}?error=${encodeURIComponent("This inquiry is closed. Reopen it first.")}#versions`);

  const settings = await getSettings();
  const party = (inquiry.adults ?? 0) + (inquiry.children ?? 0);
  const text = (n: number | undefined) => (n === undefined ? "" : String(n));
  const rows: PriceRow[] = version.options?.length
    ? version.options.map((o) => ({ name: o.name, people: String(o.people), perPerson: String(o.perPerson), cost: text(o.cost), costCurrency: o.costCurrency ?? "", rate: text(o.rate) }))
    : [{ name: "Option 1", people: party ? String(party) : "", perPerson: "", cost: "", costCurrency: found.supplierCurrency ?? "", rate: "" }];
  // A quote priced before keeps the markup it was given, even an empty one. A new quote starts from Settings.
  const markup = version.options?.length ? version.markupPct : settings.markupPct;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <Link href={`${back}#versions`} className="text-sm text-muted underline">
          ← {inquiry.destinations}
        </Link>
        <h1 className="font-display text-3xl text-navy">Prices on {versionName(version)}</h1>
        <p className="mt-1 text-sm text-muted">
          {inquiry.inquiryNo} · {version.title}. Type the same prices that are in the file you will send.
        </p>
      </div>
      <Notes note={one(sp.note)} error={one(sp.error)} />
      <PricesForm inquiryId={id} versionId={vid} currency={version.currency ?? "AUD"} markupPct={text(markup)} rows={rows} supplierName={found.supplierName} cancelHref={`${back}#versions`} />
    </div>
  );
}
