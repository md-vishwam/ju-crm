import Link from "next/link";
import { logout } from "@/app/(app)/actions";
import { currentUser } from "@/lib/auth";

// Packages, suppliers and quotes are added here as they are built.
const WORK = [
  { href: "/", label: "Follow-ups" },
  { href: "/inquiries", label: "Inquiries" },
  { href: "/customers", label: "Customers" },
];
const NAV = {
  admin: [
    ...WORK,
    { href: "/admin/people", label: "People" },
    { href: "/admin/emails", label: "Emails" },
    { href: "/admin/backups", label: "Backups" },
    { href: "/admin/settings", label: "Settings" },
  ],
  staff: WORK,
};

export async function Header() {
  const user = await currentUser();
  return (
    <header className="bg-navy text-sand">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-4 px-4 sm:gap-6 sm:px-6">
        <Link href="/" className="font-display text-xl whitespace-nowrap text-gold">
          JU CRM
        </Link>
        {user && (
          <nav className="flex flex-1 items-center gap-4 overflow-x-auto text-sm whitespace-nowrap">
            {NAV[user.role].map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-gold">
                {n.label}
              </Link>
            ))}
          </nav>
        )}
        {user && (
          <form action={logout} className="flex items-center gap-3 text-sm">
            <Link href="/account" className="whitespace-nowrap text-sand/80 hover:text-gold">
              <span className="hidden sm:inline">{user.name} · </span>Account
            </Link>
            <button className="rounded-lg border border-sand/40 px-2.5 py-1 whitespace-nowrap hover:border-gold hover:text-gold">Sign out</button>
          </form>
        )}
      </div>
    </header>
  );
}
