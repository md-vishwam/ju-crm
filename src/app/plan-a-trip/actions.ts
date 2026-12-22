"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { alert } from "@/lib/alerts";
import { CrmError } from "@/lib/customers";
import { sydneyDay } from "@/lib/inquiry-rules";
import { allow, clientIp } from "@/lib/ratelimit";
import { checkStamp, receiveWebInquiry, WebInquiryInput } from "@/lib/website-form";

export interface WebFormState {
  n: number;
  error?: string;
  /** What was typed, so nothing has to be typed again. */
  values?: Record<string, string>;
}

const FIELDS = ["firstName", "lastName", "name", "phone", "email", "kind", "tripType", "destinations", "dateFrom", "dateTo", "datesNote", "departureCity", "flights", "adults", "children", "budgetAmount", "budgetPer", "message"] as const;

/**
 * The website form. Nobody is signed in. Robots are turned away quietly: a hidden box people never
 * fill, a signed stamp of when the form was shown, and a limit on how many come from one place.
 */
export async function sendWebInquiryAction(prev: WebFormState, f: FormData): Promise<WebFormState> {
  const values: Record<string, string> = {};
  for (const k of FIELDS) {
    const v = f.get(k);
    if (typeof v === "string") values[k] = v.slice(0, 5000);
  }
  const fail = (error: string): WebFormState => ({ n: prev.n + 1, error, values });

  // A robot that fills the hidden box is thanked and nothing is kept.
  const trap = f.get("website");
  if (typeof trap === "string" && trap.trim() !== "") redirect("/plan-a-trip/thanks");
  const stamp = checkStamp(String(f.get("stamp") ?? ""));
  if (stamp === "fast") return fail("Please check your details, then press Send again.");
  if (stamp === "bad") return fail("This page has been open a long time. Please reload it, then send again.");

  if (!(await allow("website-ip", await clientIp(), 5, 3600))) return fail("Too many inquiries from here in the last hour. Please try again later, or call or WhatsApp us.");
  if (!(await allow("website-all", "all", 60, 3600))) {
    await alert("website", "Many website inquiries in one hour", ["More than 60 inquiries came from the website form in the last hour. It is taking no more for now.", "If they look like junk, the form may need a stronger check against robots."]);
    return fail("We are getting a lot of inquiries right now. Please try again in an hour, or call or WhatsApp us.");
  }

  let no: string;
  try {
    no = await receiveWebInquiry(WebInquiryInput.parse(values), sydneyDay(new Date()));
  } catch (e) {
    if (e instanceof z.ZodError) return fail(e.issues[0]?.message ?? "Please check the form.");
    if (e instanceof CrmError) return fail(e.message);
    throw e;
  }
  redirect(`/plan-a-trip/thanks?no=${encodeURIComponent(no)}`);
}
