import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";

const SCREENS = [
  { href: "/admin/people", label: "People", about: "Who can sign in, and what they can do." },
  { href: "/admin/backups", label: "Backups", about: "The nightly copy of the data." },
  { href: "/admin/settings", label: "Settings", about: "Who hears about problems." },
];

/** The admin screens in one place. */
export default async function AdminPage() {
  await requireUser("admin");
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <PageHeader title="Admin" about="For admins only. Staff don't see this page." />
      <ul className="flex flex-col gap-2">
        {SCREENS.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="flex flex-col rounded-2xl border border-line bg-card px-4 py-3 text-sm hover:border-navy">
              <span className="font-semibold text-navy">{s.label}</span>
              <span className="text-xs text-muted">{s.about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
