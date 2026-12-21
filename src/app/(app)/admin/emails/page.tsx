import { recentEmails } from "@/lib/accounts";
import { requireUser } from "@/lib/auth";
import { emailEnabled } from "@/lib/email";

const STYLE = { sent: "bg-emerald-100 text-emerald-900", not_sent: "bg-amber-100 text-amber-900", failed: "bg-red-100 text-red-900" };
const LABEL = { sent: "sent", not_sent: "not sent", failed: "failed" };

export default async function EmailsPage() {
  await requireUser("admin");
  const emails = await recentEmails(100);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl text-navy">Emails</h1>
        <p className="mt-1 text-sm text-muted">The last 100 emails JU Customers sent or tried to send.</p>
        {!emailEnabled() && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Email is not connected on this computer, so nothing goes out. Each email is kept here in full so you can test. Links in them work: treat
            this page as private.
          </p>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {emails.map((e) => (
          <li key={e._id} className="rounded-2xl border border-line bg-card p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`pill ${STYLE[e.status]}`}>{LABEL[e.status]}</span>
              <b className="text-navy">{e.subject}</b>
              <span className="text-muted">to {e.to}</span>
              <span className="ml-auto text-xs text-muted">{new Date(e.createdAt).toLocaleString("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
            {e.error && <p className="mt-1 text-xs text-red-800">{e.error}</p>}
            {e.text && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-navy underline">Show the email</summary>
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs">{e.text}</pre>
              </details>
            )}
          </li>
        ))}
        {emails.length === 0 && <li className="rounded-2xl border border-line bg-card p-6 text-sm text-muted">No emails yet.</li>}
      </ul>
    </div>
  );
}
