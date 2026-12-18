import Link from "next/link";
import { notFound } from "next/navigation";
import { InquiryForm } from "@/components/inquiry-form";
import { requireUser } from "@/lib/auth";
import { loadInquiry } from "@/lib/inquiries";
import { sydneyDay } from "@/lib/inquiry-rules";
import { travellerLabel } from "@/lib/traveller-label";

export default async function EditInquiryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const found = await loadInquiry(id);
  if (!found) notFound();
  const { inquiry: i, customer } = found;
  const today = sydneyDay(new Date());

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <Link href={`/inquiries/${i._id}`} className="text-sm text-muted underline">
          ← {i.inquiryNo}
        </Link>
        <h1 className="font-display text-3xl text-navy">Edit inquiry</h1>
        <p className="mt-1 text-sm text-muted">
          {customer.name} · {i.inquiryNo}. A field left empty is cleared.
        </p>
      </div>
      <InquiryForm
        mode="edit"
        inquiryId={i._id}
        travellers={customer.travellers.map((t) => ({ id: t.id, label: travellerLabel(t, today) }))}
        initial={{
          source: i.source,
          referredBy: i.referredBy,
          kind: i.kind,
          tripType: i.tripType,
          destinations: i.destinations,
          dateFrom: i.dateFrom,
          dateTo: i.dateTo,
          datesNote: i.datesNote,
          departureCity: i.departureCity,
          flights: i.flights,
          adults: i.adults?.toString(),
          children: i.children?.toString(),
          travellerIds: i.travellerIds,
          budgetAmount: i.budget?.amount.toString(),
          budgetPer: i.budget?.per,
          message: i.message,
          notes: i.notes,
        }}
        cancelHref={`/inquiries/${i._id}`}
      />
    </div>
  );
}
