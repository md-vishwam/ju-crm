/** Plain, readable emails: one heading, a few lines, one button. Every value is escaped. */

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Layout {
  brand: string;
  heading: string;
  lines: string[];
  button?: { label: string; url: string };
  after?: string[];
  footer?: string;
}

const COLOR = "#203048";

export function layout(l: Layout): { html: string; text: string } {
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#1f2933">${esc(t).replace(/\n/g, "<br>")}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#f8f5ee;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5ee;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffdf8;border:1px solid #e3dbc8;border-radius:14px;overflow:hidden">
<tr><td style="background:${COLOR};padding:16px 24px;color:#f8f5ee;font-size:17px;font-weight:600">${esc(l.brand)}</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:21px;color:${COLOR}">${esc(l.heading)}</h1>
${l.lines.map(p).join("\n")}
${l.button ? `<p style="margin:22px 0"><a href="${esc(l.button.url)}" style="display:inline-block;background:${COLOR};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;font-size:15px">${esc(l.button.label)}</a></p>
<p style="margin:0 0 14px;font-size:12px;color:#6b7280">If the button does not work, open this link:<br><a href="${esc(l.button.url)}" style="color:#7a5c14;word-break:break-all">${esc(l.button.url)}</a></p>` : ""}
${(l.after ?? []).map(p).join("\n")}
</td></tr>
${l.footer ? `<tr><td style="padding:14px 24px;border-top:1px solid #e3dbc8;font-size:12px;color:#6b7280">${esc(l.footer)}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
  const text = [l.heading, "", ...l.lines, ...(l.button ? ["", `${l.button.label}: ${l.button.url}`] : []), ...(l.after?.length ? ["", ...l.after] : []), ...(l.footer ? ["", "—", l.footer] : [])].join("\n");
  return { html, text };
}

const JU = "Journeys Unlimited";
/** What staff see the app called. */
export const APP = "Journeys Unlimited CRM";
const FOOTER = `${JU} · customer CRM, staff only`;

export const resetEmail = (name: string, url: string) => ({
  subject: `Reset your ${APP} password`,
  ...layout({
    brand: JU,
    heading: "Reset your password",
    lines: [`Hi ${name || "there"},`, `Someone asked to reset the password for your ${APP} account. The link works once, for 60 minutes.`],
    button: { label: "Choose a new password", url },
    after: ["If you did not ask for this, ignore this email. Your password stays the same."],
    footer: FOOTER,
  }),
});

export const inviteEmail = (name: string, url: string) => ({
  subject: `You're invited to the ${APP}`,
  ...layout({
    brand: JU,
    heading: "Set up your account",
    lines: [`Hi ${name || "there"},`, `You have been given access to the ${APP}. Choose a password to sign in. The link works once, for 7 days.`],
    button: { label: "Choose a password", url },
    after: ["Each time you sign in, we also email you a 6-digit code."],
    footer: FOOTER,
  }),
});

export const signinCodeEmail = (name: string, code: string) => ({
  subject: `${code} is your ${APP} sign-in code`,
  ...layout({
    brand: JU,
    heading: "Your sign-in code",
    lines: [`Hi ${name || "there"},`, `Enter this code to finish signing in to the ${APP}. It works once, for 10 minutes.`, code],
    after: ["If you did not just sign in, someone has your password: change it now from your account page."],
    footer: FOOTER,
  }),
});

/** Sent to a customer with the private link to their itinerary or quote. */
export const versionEmail = (o: { firstName: string; word: "quote" | "itinerary"; title: string; url: string; lastDay: string; message?: string }) => ({
  subject: `Your ${o.word} from ${JU}: ${o.title}`,
  ...layout({
    brand: JU,
    heading: `Your ${o.word} is ready`,
    lines: [`Hi ${o.firstName || "there"},`, ...(o.message ? [o.message] : []), `Your ${o.word} for ${o.title} is ready to look at. On the page you can open it, then accept it or tell us what you would like changed.`],
    button: { label: `Open your ${o.word}`, url: o.url },
    after: [`The link is private to you and works until ${o.lastDay}. Reply to this email if you have any questions.`],
    footer: JU,
  }),
});

/** Sent to staff when a customer answers on their link. `what` reads on from the name: "accepted Quote v2". */
export const customerAnswerEmail = (o: { staffName: string; customer: string; what: string; title: string; detail?: string; url: string }) => ({
  subject: `${o.customer} ${o.what}`,
  ...layout({
    brand: JU,
    heading: `${o.customer} ${o.what}`,
    lines: [`Hi ${o.staffName || "there"},`, `${o.customer} answered on their link for ${o.title}.`, ...(o.detail ? [o.detail] : [])],
    button: { label: "Open the inquiry", url: o.url },
    footer: FOOTER,
  }),
});
