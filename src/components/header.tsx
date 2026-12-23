import Link from "next/link";
import { logout } from "@/app/(app)/actions";
import { currentUser } from "@/lib/auth";

// An inquiry is the talking and quoting; a trip is what it becomes once it is won.
const WORK = [
  { href: "/", label: "Follow-ups" },
  { href: "/inquiries", label: "Inquiries" },
  { href: "/trips", label: "Trips" },
  { href: "/customers", label: "Customers" },
  { href: "/packages", label: "Packages" },
  { href: "/suppliers", label: "Suppliers" },
];
const NAV = {
  admin: [
    ...WORK,
    // Revenue and profit are for admins only. People, backups and settings sit behind one link.
    { href: "/analytics", label: "Analytics" },
    { href: "/admin", label: "Admin" },
  ],
  staff: WORK,
};

export async function Header() {
  const user = await currentUser();
  return (
    <header className="bg-navy text-sand">
      {/* On a phone the links drop below the name and wrap, so every one shows without sliding. */}
      <div className="mx-auto flex min-h-14 w-full max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 md:gap-x-6 md:px-6">
        <Link href="/" className="font-display text-xl whitespace-nowrap text-gold">
          JU Customers
        </Link>
        {user && (
          <nav className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-1 pb-1 text-sm whitespace-nowrap md:order-none md:w-auto md:flex-1 md:flex-nowrap md:overflow-x-auto md:pb-0">
            {NAV[user.role].map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-gold">
                {n.label}
              </Link>
            ))}
          </nav>
        )}
        {user && (
          <form action={logout} className="ml-auto flex items-center gap-3 text-sm">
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
