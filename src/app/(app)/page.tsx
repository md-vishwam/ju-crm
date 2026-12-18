import Link from "next/link";
import { requireUser } from "@/lib/auth";

/** Home. The inquiry and follow-up screens take this place once they are built. */
export default async function Home() {
  const user = await requireUser();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <h1 className="font-display text-3xl text-navy">Hello {user.name.split(" ")[0]}</h1>
      <p className="rounded-2xl border border-line bg-card p-5 text-sm">
        You are signed in. The customer screens (inquiries, customers, packages, suppliers, quotes and follow-ups) are being built and will appear here.
      </p>
      {user.role === "admin" && (
        <ul className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 text-sm">
          <li>
            <Link href="/admin/people" className="text-navy underline">
              People
            </Link>{" "}
            <span className="text-muted">· who can sign in</span>
          </li>
          <li>
            <Link href="/admin/emails" className="text-navy underline">
              Emails
            </Link>{" "}
            <span className="text-muted">· what the CRM has sent</span>
          </li>
          <li>
            <Link href="/admin/backups" className="text-navy underline">
              Backups
            </Link>{" "}
            <span className="text-muted">· the nightly copy of the data</span>
          </li>
          <li>
            <Link href="/admin/settings" className="text-navy underline">
              Settings
            </Link>{" "}
            <span className="text-muted">· who hears about problems</span>
          </li>
        </ul>
      )}
    </div>
  );
}
