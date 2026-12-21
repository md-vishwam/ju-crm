import type { Metadata } from "next";
import { connection } from "next/server";
import { WebForm } from "./web-form";
import { PublicShell } from "./shell";
import { sydneyDay } from "@/lib/inquiry-rules";
import { formStamp } from "@/lib/website-form";

export const metadata: Metadata = { title: "Plan a trip · Journeys Unlimited", description: "Tell us about the trip you have in mind. We will get back to you within a day." };

/** The public form the website links to. Each inquiry lands in the CRM for the person chosen in Settings. */
export default async function PlanATripPage() {
  await connection();
  return (
    <PublicShell>
      <div>
        <h1 className="font-display text-3xl text-navy">Plan a trip</h1>
        <p className="mt-2 text-sm text-muted">Tell us what you have in mind. We will get back to you within a day, by phone, WhatsApp or email.</p>
      </div>
      <WebForm stamp={formStamp()} today={sydneyDay(new Date())} />
    </PublicShell>
  );
}
