import Link from "next/link";
import { connection } from "next/server";
import { ResetForm } from "@/components/account-forms";
import { one } from "@/components/ui";
import { peekToken } from "@/lib/accounts";

export default async function ResetPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const token = one((await searchParams).token) ?? "";
  const found = token ? await peekToken(token, ["reset", "invite"]) : null;
  const inviting = found?.type === "invite";
  return (
    <div className="mx-auto mt-12 w-full max-w-sm rounded-2xl border border-line bg-card p-8">
      <h1 className="font-display text-3xl text-navy">{inviting ? "Welcome" : "Choose a new password"}</h1>
      {found ? (
        <>
          <p className="mt-1 mb-6 text-sm text-muted">For {found.user.email}</p>
          <ResetForm token={token} inviting={inviting} />
        </>
      ) : (
        <div className="mt-4 flex flex-col gap-3 text-sm">
          <p>This link has expired or was already used.</p>
          <Link href="/forgot" className="text-gold-ink underline">
            Get a new link
          </Link>
        </div>
      )}
    </div>
  );
}
