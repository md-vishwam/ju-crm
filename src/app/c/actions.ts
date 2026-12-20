"use server";

import { redirect } from "next/navigation";
import { answerByLink } from "@/lib/customer-link";
import { CrmError } from "@/lib/customers";
import { TOKEN } from "@/lib/link-token";
import { allowAll, clientIp } from "@/lib/ratelimit";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

/**
 * A customer's answer from their private link. Nobody is signed in here: the link is the permission,
 * and it is checked again inside. Tries are limited per visitor and per link.
 */
export async function answerLinkAction(f: FormData) {
  const vid = str(f, "vid");
  const token = str(f, "token");
  // An address that could not be a link goes to the same page as any dead link.
  if (!/^[0-9a-f]{24}$/.test(vid) || !TOKEN.test(token)) redirect("/c/0/0");
  const back = `/c/${vid}/${token}`;
  if (
    !(await allowAll([
      ["link-answer-ip", await clientIp(), 20, 15 * 60],
      ["link-answer", vid, 20, 15 * 60],
    ]))
  )
    redirect(`${back}?error=${encodeURIComponent("Too many tries. Please wait a few minutes and try again.")}`);
  try {
    await answerByLink(vid, token, { answer: str(f, "answer"), optionId: str(f, "optionId"), text: str(f, "text") });
  } catch (e) {
    if (e instanceof CrmError) redirect(`${back}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(back);
}
