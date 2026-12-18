import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cancelSignin, resendSigninCode, verifySigninCode } from "@/app/(app)/actions";
import { one } from "@/components/ui";
import { currentUser, HOME } from "@/lib/auth";
import { collections } from "@/lib/db";
import { pendingSignin } from "@/lib/signin-code";

const ERRORS: Record<string, string> = {
  wrong: "That code isn't right. Check the latest email and try again.",
  limit: "Too many tries. Wait 15 minutes and sign in again.",
};

/** Hides most of an address: op•••s@journeysunlimited.au. */
const hint = (email: string) => {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}•••${name.length > 3 ? name.slice(-1) : ""}@${domain}`;
};

export default async function SigninCodePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Looking the code up compares its expiry with the time now, so this page is always built per request.
  await connection();
  const user = await currentUser();
  if (user) redirect(HOME);
  const pending = await pendingSignin();
  if (!pending) redirect("/login?error=code-expired");
  const sp = await searchParams;
  const error = one(sp.error);
  const { users } = await collections();
  const email = (await users.findOne({ _id: pending.userId }, { projection: { email: 1 } }))?.email ?? "";

  return (
    <div className="mx-auto mt-12 w-full max-w-sm rounded-2xl border border-line bg-card p-8">
      <h1 className="font-display text-3xl text-navy">Check your email</h1>
      <p className="mt-1 text-sm text-muted">We sent a 6-digit code to {hint(email)}. It works for 10 minutes.</p>
      {sp.sent !== undefined && <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">A new code is on its way. Earlier codes no longer work.</p>}
      <form action={verifySigninCode} className="mt-6 flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Sign-in code
          <input
            className="field text-center text-2xl tracking-[0.4em]"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            required
            autoFocus
          />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {ERRORS[error] ?? "That didn't work. Sign in again."}
          </p>
        )}
        <button className="btn">Sign in</button>
      </form>
      <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <form action={resendSigninCode}>
          <button className="text-gold-ink underline">Send a new code</button>
        </form>
        <form action={cancelSignin}>
          <button className="text-muted underline">Start again</button>
        </form>
      </div>
    </div>
  );
}
