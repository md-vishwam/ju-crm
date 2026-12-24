import { notFound } from "next/navigation";
import { EditTripForm } from "./edit-form";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { SOURCE, sydneyDay, TRIP_TYPE } from "@/lib/inquiry-rules";
import { travellerLabel } from "@/lib/traveller-label";
import { loadTrip } from "@/lib/trips";

/** Changes a trip's details: where, when and who. Money, documents and the supplier are changed on the trip's own page. */
export default async function EditTripPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const found = await loadTrip(id);
  if (!found) notFound();
  const { trip: t, customer } = found;
  const today = sydneyDay(new Date());

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHeader back={{ href: `/trips/${t._id}`, label: t.tripNo }} title="Edit trip" about={`${customer.name} · ${t.tripNo}. Its money, documents and supplier are changed on the trip's page.`} />
      <EditTripForm
        start={{
          id: t._id,
          destinations: t.destinations,
          dateFrom: t.dateFrom,
          dateTo: t.dateTo,
          tripType: t.tripType,
          departureCity: t.departureCity ?? "",
          adults: t.adults === undefined ? "" : String(t.adults),
          children: t.children === undefined ? "" : String(t.children),
          source: t.source,
          referredBy: t.referredBy ?? "",
          notes: t.notes ?? "",
          travellerIds: t.travellerIds,
        }}
        travellers={customer.travellers.map((x) => ({ id: x.id, label: travellerLabel(x, today) }))}
        customer={{ id: customer._id, name: customer.name }}
        tripTypes={Object.entries(TRIP_TYPE)}
        sources={Object.entries(SOURCE)}
      />
    </div>
  );
}
