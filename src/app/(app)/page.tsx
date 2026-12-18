import Link from "next/link";
import { InquiryLine } from "@/components/inquiry-row";
import { requireUser } from "@/lib/auth";
import { followUps, type InquiryRow } from "@/lib/inquiries";
import { formatDay, sydneyDay } from "@/lib/inquiry-rules";

/** Home: what needs doing today, and what is waiting on someone else. */
export default async function FollowUpsPage() {
  const user = await requireUser();
  const now = new Date();
  const today = sydneyDay(now);
  const f = await followUps(today);
  const open = new Set([...f.overdue, ...f.today, ...f.later, ...f.supplier, ...f.customer, ...f.undated].map((r) => r.doc._id)).size;

  const sections: { title: string; hint: string; rows: InquiryRow[]; empty?: string }[] = [
    { title: "Overdue", hint: "The follow-up day has passed.", rows: f.overdue },
    { title: "Due today", hint: "Follow up today.", rows: f.today, empty: "Nothing is due today." },
    { title: "Waiting on supplier", hint: "A supplier has the itinerary or the quote request. Longest wait first.", rows: f.supplier },
    { title: "Waiting on customer", hint: "The customer has packages, an itinerary or a quote. Longest wait first.", rows: f.customer },
    { title: "Your move, no follow-up date", hint: "Nothing is waiting on anyone else and no day is set, so these are easy to forget.", rows: f.undated },
    { title: "Coming up", hint: "Follow-ups on later days, soonest first.", rows: f.later },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-navy">Follow-ups</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDay(today, { weekday: true })} · Hello {user.name.split(" ")[0]} · {open === 0 ? "no open inquiries" : `${open} open ${open === 1 ? "inquiry" : "inquiries"}`}
          </p>
        </div>
        <Link href="/inquiries/new" className="btn">
          + Add an inquiry
        </Link>
      </div>

      {open === 0 && (
        <p className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">
          Nothing to follow up. When an inquiry comes in, add it straight away: paste the WhatsApp message and set the day to get back to them.
        </p>
      )}

      {sections
        .filter((s) => s.rows.length > 0 || (s.empty && open > 0))
        .map((s) => (
          <section key={s.title} className="flex flex-col gap-2">
            <div>
              <h2 className="font-display text-xl text-navy">
                {s.title} <span className="font-sans text-sm text-muted">({s.rows.length})</span>
              </h2>
              <p className="text-xs text-muted">{s.hint}</p>
            </div>
            {s.rows.map((r) => (
              <InquiryLine key={r.doc._id} row={r} today={today} now={now} />
            ))}
            {s.rows.length === 0 && <p className="rounded-2xl border border-line bg-card px-4 py-3 text-sm text-muted">{s.empty}</p>}
          </section>
        ))}
    </div>
  );
}
