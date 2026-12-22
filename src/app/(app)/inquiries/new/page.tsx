import { InquiryForm } from "@/components/inquiry-form";
import { one } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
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
      <PageHeader
        back={customer ? { href: `/customers/${customer._id}`, label: customer.name } : { href: "/inquiries", label: "Inquiries" }}
        title="Add an inquiry"
        about="Only the name, a way to reply and where they want to go are needed. Fill in the rest as you learn it."
      />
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
