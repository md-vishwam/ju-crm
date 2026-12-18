import type { Instrumentation } from "next";

/** Emails an alert when a page, action or route fails on the server (see lib/alerts.ts for limits). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  // Redirects and not-found pages travel as errors too; they are not problems.
  if (digest?.startsWith("NEXT_")) return;
  const message = err instanceof Error ? err.message : String(err);
  const { alert } = await import("./lib/alerts");
  await alert(`server-error:${context.routePath}`, `Something failed on ${context.routePath}`, [
    `${request.method} ${request.path.split("?")[0]}`,
    `What failed: ${message.slice(0, 300)}`,
    ...(digest ? [`Error code shown to the user: ${digest}`] : []),
    `Kind: ${context.routeType}. Vercel's runtime logs have the full error.`,
  ]);
};
