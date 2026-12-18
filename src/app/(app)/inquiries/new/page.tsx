import Link from "next/link";
import { InquiryForm } from "@/components/inquiry-form";
import { one } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { loadCustomer } from "@/lib/customers";
import { addDays, sydneyDay } from "@/lib/inquiry-rules";
import { travellerLabel } from "@/lib/traveller-label";

export default async function NewInquiryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const customerId = one(sp.customer);
  const customer = customerId ? await loadCustomer(customerId) : null;
  const today = sydneyDay(new Date());

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div>
        <Link href={customer ? `/customers/${customer._id}` : "/inquiries"} className="text-sm text-muted underline">
          ← {customer ? customer.name : "Inquiries"}
        </Link>
        <h1 className="font-display text-3xl text-navy">Add an inquiry</h1>
        <p className="mt-1 text-sm text-muted">Only the name, a way to reply and where they want to go are needed. Fill in the rest as you learn it.</p>
      </div>
      <InquiryForm
        mode="new"
        customer={customer ? { id: customer._id, name: customer.name } : undefined}
        travellers={(customer?.travellers ?? []).map((t) => ({ id: t.id, label: travellerLabel(t, today) }))}
        initial={{ followUpOn: addDays(today, 1) }}
        cancelHref={customer ? `/customers/${customer._id}` : "/inquiries"}
      />
    </div>
  );
}
