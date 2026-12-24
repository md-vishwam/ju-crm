/**
 * End-to-end check of sign-in and the admin screens, against the real database.
 *
 * It drives the pages the way a browser with JavaScript off would: it reads each form and posts it
 * back. Emails are not sent on a computer with no email key, so links and codes are read from the
 * outbox. Everything it makes uses @example.invalid addresses and is removed by the last phase.
 *
 *   npm run build && FILES_ON_DISK=1 npx next start -p 3100   # in one terminal
 *     (uploads go to the R2 bucket named in crm.env.local, which must be the dev bucket; with no
 *      bucket set, FILES_ON_DISK=1 keeps them in .data/files so uploads can still be tested)
 *   node scripts/flow-test.mjs all                 # in another: every phase, then the clean-up
 *   node scripts/flow-test.mjs a                   # or one phase at a time: a b c d i j k l m n o p q r s t u v w x both team1 team2 team3 web trips e f g, then z (y by itself, see its note)
 *   node scripts/flow-test.mjs z                   # the clean-up alone; safe to run any time
 *
 * Phases run in order and pass sign-in cookies and passwords to each other through
 * .data/flow-test-state.json (never committed). Start with an empty set of test people: run z first
 * if an earlier run was cut short.
 */
import { AwsClient } from "aws4fetch";
import { MongoClient } from "mongodb";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

for (const f of ["crm.env.local", ".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);

// Where uploaded files are kept during this run. The same rule as the app: the R2 bucket when its three
// settings are present (use the ju-crm-dev bucket on a computer, never the live one), otherwise .data/files.
const R2 = (() => {
  const url = process.env.R2_BUCKET_URL?.trim().replace(/\/+$/, "");
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!url || !accessKeyId || !secretAccessKey || !/^https:\/\/[^/]+\.r2\.cloudflarestorage\.com\/[a-z0-9-]+$/.test(url)) return null;
  return { url, client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto", retries: 2 }) };
})();
const DISK = path.resolve(".data/files");
const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((n) => (statSync(path.join(dir, n)).isDirectory() ? walk(path.join(dir, n)) : [path.join(dir, n)])) : []);
const store = {
  name: R2 ? "the R2 bucket" : "this computer",
  async read(key) {
    if (!R2) return existsSync(path.join(DISK, key)) ? readFileSync(path.join(DISK, key)) : null;
    const res = await R2.client.fetch(`${R2.url}/${key}`);
    const body = Buffer.from(await res.arrayBuffer());
    return res.ok ? body : null;
  },
  async has(key) {
    return (await this.read(key)) !== null;
  },
  /** Every stored file whose address starts with `prefix` (a folder, ending in /). */
  async list(prefix) {
    if (!R2) return walk(path.join(DISK, prefix)).map((f) => path.relative(DISK, f).split(path.sep).join("/"));
    const res = await R2.client.fetch(`${R2.url}?list-type=2&prefix=${encodeURIComponent(prefix)}`);
    const xml = await res.text();
    if (!res.ok) throw new Error(`could not list ${prefix} in the bucket: ${res.status} ${xml.slice(0, 200)}`);
    return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
  },
  async remove(key) {
    if (!R2) return rmSync(path.join(DISK, key), { force: true });
    await (await R2.client.fetch(`${R2.url}/${key}`, { method: "DELETE" })).arrayBuffer();
  },
};

const BASE = (process.env.FLOW_TEST_URL || "http://localhost:3100").replace(/\/+$/, "");
const ADMIN = "test-admin@example.invalid";
const STAFF = "test-staff@example.invalid";
const TEST_EMAIL = /@example\.invalid$/;
// Phone numbers set aside for tests and drama: they belong to nobody.
const TEST_PHONES = ["61491570006", "61491570156", "61491570157", "61491570158", "61491570159", "61491570110", "61491570313", "61491570737", "61491571266"];
const RESTORE_DB = "jucrm_restore_test";
const BACKUP_FILE = path.join(tmpdir(), "ju-crm-flow-test.json.gz");
const STATE_FILE = path.resolve(".data/flow-test-state.json");
const ALERT_TO = "maulik@journeysunlimited.au";

const pw = () => `Test-${randomBytes(9).toString("base64url")}`;
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { pw: { one: pw(), two: pw(), three: pw(), staff: pw() }, cookies: {}, results: [] };
const saveState = () => {
  mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state));
};

const client = new MongoClient(process.env.MONGODB_URI.trim(), { serverSelectionTimeoutMS: 15000 });
await client.connect();
const dbName = process.env.MONGODB_DB?.trim() || "jucrm";
const db = client.db(dbName);
// Never run against a database real people use: the live site's has people who are not test people.
if ((await db.collection("users").countDocuments({ email: { $not: /@example\.invalid$/ } })) > 0) {
  console.error(`${dbName} has real people in it, so the flow test will not run there. Use a test database: MONGODB_DB=jucrm_dev.`);
  process.exit(2);
}
const col = (n) => db.collection(n);
const sha = (t) => createHash("sha256").update(t).digest("hex");

let phase = "";
const check = (name, ok, detail = "") => {
  state.results.push({ phase, name, ok: !!ok });
  if (phase && phase !== "z") saveState(); // kept as it goes, so a phase that is cut short still shows what it got through
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  [${String(detail).slice(0, 240)}]` : ""}`);
};

/**
 * A long page arrives in pieces: a placeholder where a piece belongs, the piece itself further down,
 * and a one-line script that moves it into place. A browser runs that script; this does the same
 * move, so a form reads whole (its last fields and buttons can be among the late pieces).
 */
function stitch(html) {
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    html = html.replace(/<template id="(P:\w+)"><\/template>/g, (placeholder, pid) => {
      const call = new RegExp(`\\$RS\\("(S:\\w+)","${pid}"\\)`).exec(html);
      if (!call) return placeholder;
      // The piece sits in a hidden wrapper that suits where it belongs: a div, or a select for options, and so on.
      const open = new RegExp(`<(\\w+)[^>]*\\bid="${call[1]}"[^>]*>`).exec(html);
      if (!open) return placeholder;
      const from = open.index + open[0].length;
      const to = html.lastIndexOf(`</${open[1]}>`, call.index);
      if (to < from) return placeholder;
      moved = true;
      return html.slice(from, to);
    });
    if (!moved) break;
  }
  return html;
}

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([A-Za-z_:$][\w:$.-]*)(?:="([^"]*)")?/g)].map((m) => [m[1].toLowerCase(), unesc(m[2] ?? "")]));
// React puts <!-- --> between pieces of text that sit side by side; those are not gaps.
const textOf = (html) => unesc(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

/** A browser with JavaScript off: keeps cookies, follows redirects, fills and posts forms. */
class Browser {
  constructor(name) {
    this.name = name;
    this.cookies = new Map(Object.entries(state.cookies[name] ?? {}));
  }
  save() {
    state.cookies[this.name] = Object.fromEntries(this.cookies);
    saveState();
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  store(res) {
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(";")[0];
      const i = pair.indexOf("=");
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /max-age=0/i.test(c) || /expires=Thu, 01 Jan 1970/i.test(c)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    this.save();
  }
  async follow(res, hops = []) {
    this.store(res);
    if (res.status >= 300 && res.status < 400 && hops.length < 6) {
      const loc = new URL(res.headers.get("location"), BASE);
      await res.arrayBuffer();
      return this.follow(await fetch(loc, { headers: { cookie: this.header() }, redirect: "manual" }), [...hops, loc.pathname + loc.search]);
    }
    const html = stitch(await res.text());
    // A page that has started streaming can't send an HTTP redirect any more: it sends this tag instead.
    const meta = /<meta id="__next-page-redirect" http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(html);
    if (meta && hops.length < 6) {
      const loc = new URL(unesc(meta[1]), BASE);
      return this.follow(await fetch(loc, { headers: { cookie: this.header() }, redirect: "manual" }), [...hops, loc.pathname + loc.search]);
    }
    return { status: res.status, html, text: textOf(html), hops };
  }
  async get(p) {
    const r = await this.follow(await fetch(BASE + p, { headers: { cookie: this.header() }, redirect: "manual" }));
    return { ...r, path: r.hops.at(-1) ?? p };
  }
  /** Finds the form on the page whose HTML contains `marker`, fills it in and posts it. */
  async submit(p, marker, fields = {}, button) {
    return this.post(await this.get(p), marker, fields, button, p);
  }
  /** Posts a form from a page fetched earlier: what a browser tab left open would send. */
  async post(page, marker, fields = {}, button, p = page.path) {
    const forms = [...page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[0]);
    const form = forms.find((f) => f.includes(marker));
    if (!form) throw new Error(`No form containing ${marker} on ${p} (landed on ${page.path}, ${forms.length} forms there)`);
    const body = new FormData();
    for (const m of form.matchAll(/<input\b[^>]*>/g)) {
      const a = attrs(m[0]);
      if (a.type === "hidden" && a.name) body.append(a.name, a.value ?? "");
    }
    for (const m of form.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
      const a = attrs(m[1]);
      const chosen = [...m[2].matchAll(/<option\b([^>]*)>/g)].map((o) => attrs(o[1]));
      const pick = chosen.find((o) => "selected" in o) ?? chosen[0];
      if (a.name && !(a.name in fields)) body.append(a.name, pick?.value ?? "");
    }
    if (button) {
      const b = [...form.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find((m) => m[2].includes(button));
      if (!b) throw new Error(`No button "${button}" in the form on ${p}`);
      const a = attrs(b[1]);
      if (a.name) body.append(a.name, a.value ?? "");
    }
    // A list of values fills a repeated field (days, ticked boxes); a File is an upload.
    for (const [k, v] of Object.entries(fields)) {
      body.delete(k);
      for (const one of Array.isArray(v) ? v : [v]) body.append(k, one);
    }
    // FLOW_DEBUG=1 shows what each form posts (file contents left out).
    if (process.env.FLOW_DEBUG) console.log(`      post ${page.path}:`, [...body.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => `${k}=${typeof v === "string" ? v.slice(0, 40) : "<file>"}`).join(" & "));
    const res = await fetch(BASE + page.path, { method: "POST", body, headers: { cookie: this.header(), origin: BASE }, redirect: "manual" });
    const r = await this.follow(res);
    return { ...r, path: r.hops.at(-1) ?? page.path };
  }
}

const lastEmail = async (to, kind) => (await col("outbox").find({ to, kind }).sort({ createdAt: -1 }).limit(1).toArray())[0];
const linkToken = (mail) => /\/reset\?token=([A-Za-z0-9_-]+)/.exec(mail?.text ?? "")?.[1];
const codeOf = (mail) => /^(\d{6}) is your/.exec(mail?.subject ?? "")?.[1];
const person = (email) => col("users").findOne({ email });
const run = (...args) => execFileSync("npm", ["run", "-s", ...args], { encoding: "utf8", stdio: "pipe" });

/** Password, then the emailed code. */
async function signIn(b, email, password) {
  const r1 = await b.submit("/login", 'name="password"', { email, password });
  if (!r1.path.startsWith("/login/code")) return { step: "password", r: r1 };
  const r2 = await b.submit("/login/code", 'name="code"', { code: codeOf(await lastEmail(email, "signin_code")) });
  return { step: "code", r: r2 };
}

/** What the customer and inquiry phases share: a signed-in admin, today's date in Sydney, and the test records made so far. */
async function crm() {
  const admin = new Browser("admin");
  if ((await admin.get("/")).path !== "/") await signIn(admin, ADMIN, state.adminPw);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const plus = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const mine = () => col("customers").find({ $or: [{ email: TEST_EMAIL }, { phoneKey: { $in: TEST_PHONES } }] }).sort({ createdAt: 1 }).toArray();
  const theirs = async () => col("inquiries").find({ customerId: { $in: (await mine()).map((c) => c._id) } }).sort({ createdAt: 1 }).toArray();
  const trip = { source: "whatsapp", kind: "ideas", tripType: "holiday", flights: "unsure", budgetPer: "total" };
  const add = (fields) => admin.submit("/inquiries/new", 'name="destinations"', { ...trip, ...fields });
  // The text of one list on the Follow-ups page, found by its heading.
  const section = (page, title) => {
    const part = page.html.split("<section").slice(1).map((x) => x.split("</section>")[0]).find((x) => textOf(x.slice(0, x.indexOf("</h2>"))).includes(title));
    return part ? textOf(part) : "";
  };
  const [asha] = await mine();
  const [inq1] = await theirs();
  const inquiry = () => col("inquiries").findOne({ _id: inq1._id });
  const customer = () => col("customers").findOne({ _id: asha._id });
  return { admin, today, plus, mine, theirs, trip, add, section, asha, inq1, inquiry, customer, page1: `/inquiries/${inq1?._id}`, cPage: `/customers/${asha?._id}` };
}

/** What the rounds phases share: the test supplier and inquiry made by phase p, and ways to look at them. */
async function rounds() {
  const base = await crm();
  const supplier = await col("suppliers").findOne({ name: "Test Rounds Supplier (test)" });
  const customer = await col("customers").findOne({ phoneKey: "61491570110" });
  const first = customer ? await col("inquiries").findOne({ customerId: customer._id }) : null;
  if (!supplier || !first) throw new Error("The rounds test supplier or inquiry is missing: run phase p first.");
  return {
    ...base,
    supplier,
    first,
    iPage: `/inquiries/${first._id}`,
    inq: () => col("inquiries").findOne({ _id: first._id }),
    requests: () => col("supplier_requests").find({ inquiryId: first._id }).sort({ createdAt: 1 }).toArray(),
    versions: () => col("versions").find({ inquiryId: first._id }).sort({ no: 1 }).toArray(),
    history: async () => (await col("activity").find({ inquiryId: first._id }).sort({ at: 1 }).toArray()).map((a) => a.text),
    pdf: (name) => new File([`%PDF-1.4\n% flow test ${randomBytes(4).toString("hex")}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`], name, { type: "application/pdf" }),
  };
}

/** What the customer-link phases share: the test inquiry made by phase w, and ways to look at it. */
async function linked() {
  const base = await crm();
  const customer = await col("customers").findOne({ phoneKey: "61491570158" });
  const first = customer ? await col("inquiries").findOne({ customerId: customer._id }) : null;
  if (!first) throw new Error("The link test inquiry is missing: run phase w first.");
  return {
    ...base,
    first,
    iPage: `/inquiries/${first._id}`,
    inq: () => col("inquiries").findOne({ _id: first._id }),
    versions: () => col("versions").find({ inquiryId: first._id }).sort({ no: 1 }).toArray(),
    activity: () => col("activity").find({ inquiryId: first._id }).sort({ at: 1 }).toArray(),
    pdf: (name) => new File([`%PDF-1.4\n% flow test ${randomBytes(4).toString("hex")}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`], name, { type: "application/pdf" }),
    // The newest customer link on a staff page, as a path on this site.
    linkOf: (html) => /value="https?:\/\/[^"/]+(\/c\/[0-9a-f]{24}\/[A-Za-z0-9_-]{43})"/.exec(html)?.[1] ?? null,
    lastMail: (kind) => col("outbox").find({ kind }).sort({ createdAt: -1 }).limit(1).next(),
  };
}

/** What the team phases share: the test inquiry made by team1, both test people signed in, and ways to look. */
async function teamwork() {
  const base = await crm();
  const staff = new Browser("staff");
  if ((await staff.get("/")).path !== "/") await signIn(staff, STAFF, state.pw.staff);
  const me = await person(ADMIN);
  const other = await person(STAFF);
  const customer = await col("customers").findOne({ email: "test-team@example.invalid" });
  const first = customer ? await col("inquiries").findOne({ customerId: customer._id }) : null;
  return {
    ...base,
    staff,
    me,
    other,
    customer,
    first,
    iPage: first ? `/inquiries/${first._id}` : null,
    tPage: customer ? `/customers/${customer._id}` : null,
    inq: () => col("inquiries").findOne({ _id: first._id }),
    tasks: () => col("tasks").find({ customerId: customer._id }).sort({ createdAt: 1 }).toArray(),
    activity: () => col("activity").find({ inquiryId: first._id }).sort({ at: 1 }).toArray(),
  };
}

const PHASES = {
  // ------------------------------------------------------------ plumbing, invitation, first sign-in
  async a() {
    // Remembered once per run, so the clean-up can put the usual markup back as it was.
    if (!("markupBefore" in state)) state.markupBefore = (await col("settings").findOne({ _id: "settings" }))?.markupPct ?? null;
    const health = await (await fetch(BASE + "/api/health")).json();
    check("health: database reachable, session secret set", health.database === "reachable" && health.sessionSecretSet && (health.databaseNameLooksRight || dbName !== "jucrm"), JSON.stringify(health));
    check(`health says where files go, and it matches this run (${store.name})`, R2 ? health.fileStorage === "r2" : ["this computer", "off"].includes(health.fileStorage), JSON.stringify(health));
    const anon = new Browser("anon");
    const home = await anon.get("/");
    check("not signed in: home sends you to the sign-in page", home.path === "/login" && home.text.includes("Sign in"), home.path);
    check("not signed in: People sends you to the sign-in page", (await anon.get("/admin/people")).path === "/login");
    check("nightly job refuses a caller without the secret", (await fetch(BASE + "/api/cron/nightly")).status === 401);
    const dl = await fetch(BASE + "/admin/backups/file?name=backups/x.json.gz", { redirect: "manual" });
    check("backup download refuses a caller who is not signed in", dl.status >= 300 && dl.status < 400, dl.status);

    // The first person, as `npm run db:seed` adds them: invited, no password.
    await col("users").insertOne({ _id: randomBytes(12).toString("hex"), email: ADMIN, name: "Test Admin", role: "admin", status: "invited", sessionVersion: 0, createdAt: new Date() });
    const me = await person(ADMIN);
    const invite = randomBytes(32).toString("base64url");
    await col("tokens").insertOne({ _id: sha(invite), type: "invite", userId: me._id, createdAt: new Date(), expiresAt: new Date(Date.now() + 3600_000) });

    const early = await anon.submit("/login", 'name="password"', { email: ADMIN, password: state.pw.one });
    check("an invited person can't sign in before choosing a password", early.path.startsWith("/login?error=1"), early.path);
    const welcome = await anon.get(`/reset?token=${invite}`);
    check("the invitation link opens the welcome page for that email", welcome.text.includes("Welcome") && welcome.text.includes(ADMIN), welcome.text.slice(0, 200));
    // The messages for these two appear through JavaScript, which this test does not run: it checks nothing was saved.
    await anon.submit(`/reset?token=${invite}`, 'name="confirm"', { password: state.pw.one, confirm: state.pw.one + "x" });
    check("two different passwords are refused (nothing saved)", (await person(ADMIN)).status === "invited" && !(await person(ADMIN)).passwordHash);
    await anon.submit(`/reset?token=${invite}`, 'name="confirm"', { password: "short", confirm: "short" });
    check("a short password is refused (nothing saved)", (await person(ADMIN)).status === "invited" && !(await person(ADMIN)).passwordHash);
    const set = await anon.submit(`/reset?token=${invite}`, 'name="confirm"', { password: state.pw.one, confirm: state.pw.one });
    const after = await person(ADMIN);
    state.adminPw = state.pw.one;
    check("choosing a password activates the account, and the password is stored hashed", set.path.startsWith("/login?reset=1") && after.status === "active" && /^\$2[aby]\$12\$/.test(after.passwordHash ?? ""), set.path);
    check("the invitation link works only once", (await anon.get(`/reset?token=${invite}`)).text.includes("expired or was already used"));

    const admin = new Browser("admin");
    const wrong = await admin.submit("/login", 'name="password"', { email: ADMIN, password: "not-the-password" });
    check("a wrong password is refused", wrong.path.startsWith("/login?error=1") && wrong.text.includes("do not match"), wrong.path);
    const unknown = await admin.submit("/login", 'name="password"', { email: "nobody@example.invalid", password: state.pw.one });
    check("an unknown email gets the same answer as a wrong password", unknown.path.startsWith("/login?error=1"), unknown.path);
    const step1 = await admin.submit("/login", 'name="password"', { email: ADMIN, password: state.pw.one });
    check("the right password leads to the code page, not in", step1.path.startsWith("/login/code") && step1.text.includes("6-digit code") && !admin.cookies.has("jucrm_session"), step1.path);
    check("the code page hides most of the email address", step1.text.includes("te•••n@example.invalid") && !step1.text.includes(ADMIN), step1.text.slice(0, 200));
    check("the code page has no 'trust this browser' box", !/trust/i.test(step1.html));
    const mail1 = await lastEmail(ADMIN, "signin_code");
    check("the sign-in code email is logged", ["not_sent", "sent"].includes(mail1?.status) && !!codeOf(mail1), mail1?.status);
    const stillOut = await admin.get("/");
    check("with the password but no code you are still signed out", stillOut.path === "/login", stillOut.path);
    const realCode = codeOf(mail1);
    const wrongCode = await admin.submit("/login/code", 'name="code"', { code: realCode === "000000" ? "111111" : "000000" });
    check("a wrong code is refused", wrongCode.path.startsWith("/login/code?error=wrong"), wrongCode.path);
    const resend = await admin.submit("/login/code", "Send a new code");
    const mail2 = await lastEmail(ADMIN, "signin_code");
    check("'Send a new code' emails a new code", resend.path.startsWith("/login/code?sent=1") && String(mail2._id) !== String(mail1._id), resend.path);
    if (codeOf(mail2) !== realCode) {
      const old = await admin.submit("/login/code", 'name="code"', { code: realCode });
      check("the earlier code no longer works", old.path.startsWith("/login/code?error=wrong"), old.path);
    }
    const good = await admin.submit("/login/code", 'name="code"', { code: codeOf(mail2) });
    check("the right code signs you in", good.path === "/" && good.text.includes("Hello Test") && admin.cookies.has("jucrm_session"), good.path + " " + good.text.slice(0, 120));
    check("the header shows the work screens, Admin and Sign out", ["Follow-ups", "Inquiries", "Customers", "Packages", "Suppliers", "Admin", "Sign out"].every((w) => good.text.includes(w)));
    const adminHome = await admin.get("/admin");
    check("the Admin page lists People, Backups and Settings, and no Emails screen", ["/admin/people", "/admin/backups", "/admin/settings"].every((h) => adminHome.html.includes(`href="${h}"`)) && !adminHome.html.includes('href="/admin/emails"'), adminHome.text.slice(0, 200));
    const people = await admin.get("/admin/people");
    check("on People, adding a person is a header button that opens its own page", people.html.includes('href="/admin/people/new"') && people.text.includes("+ Add a person") && !people.html.includes('name="email"'), people.text.slice(0, 200));
    check("the used code can't be used again", !(await col("tokens").findOne({ userId: me._id, type: "signin", usedAt: { $exists: false } })));
  },

  // ------------------------------------------------------------ people: add a person, what staff can see
  async b() {
    const admin = new Browser("admin");
    const people = await admin.get("/admin/people");
    check("People lists you, marked (you), with no way to remove yourself", people.text.includes("Test Admin (you)") && !people.html.includes("Remove access"), people.text.slice(0, 300));
    const bad = await admin.submit("/admin/people/new", 'name="email"', { name: "X", email: "not-an-email", role: "staff" });
    check("adding a person with a bad email is refused", bad.text.includes("Check the form"), bad.path);
    const inv = await admin.submit("/admin/people/new", 'name="email"', { name: "Test Staff", email: "Test-Staff@Example.invalid", role: "staff" });
    const staffDoc = await person(STAFF);
    check("adding a person sends an invitation; the email is stored in lower case", inv.text.includes("Invitation sent to " + STAFF) && staffDoc?.status === "invited" && staffDoc?.role === "staff", inv.text.slice(0, 300));
    const dup = await admin.submit("/admin/people/new", 'name="email"', { name: "Test Staff", email: STAFF, role: "staff" });
    check("the same email can't be added twice", dup.text.includes("already has an account"), dup.text.slice(0, 300));
    const invMail1 = await lastEmail(STAFF, "invite");
    const again = await admin.submit("/admin/people", "Send invitation again");
    const invMail2 = await lastEmail(STAFF, "invite");
    check("'Send invitation again' sends a new link", again.text.includes("new invitation") && !!linkToken(invMail2) && linkToken(invMail2) !== linkToken(invMail1), again.text.slice(0, 200));
    const staff = new Browser("staff");
    check("the earlier invitation link no longer works", (await staff.get(`/reset?token=${linkToken(invMail1)}`)).text.includes("expired or was already used"));
    await staff.submit(`/reset?token=${linkToken(invMail2)}`, 'name="confirm"', { password: state.pw.staff, confirm: state.pw.staff });
    const sIn = await signIn(staff, STAFF, state.pw.staff);
    check("the new person can sign in (password, then code)", sIn.step === "code" && sIn.r.path === "/" && sIn.r.text.includes("Hello Test"), sIn.r.path);
    check("staff see no Admin link in the header", !sIn.r.html.includes('href="/admin"') && sIn.r.html.includes('href="/inquiries"'), sIn.r.text.slice(0, 200));
    const blocked = [];
    for (const p of ["/admin", "/admin/people", "/admin/backups", "/admin/settings", "/admin/backups/file?name=backups/x.json.gz"]) blocked.push((await staff.get(p)).path);
    check("staff are turned away from every admin screen and from backup downloads", blocked.every((p) => p === "/"), blocked.join(" "));
    const allowed = [];
    for (const p of ["/inquiries", "/customers", "/inquiries/new"]) allowed.push((await staff.get(p)).path);
    check("staff can open Inquiries, Customers and the add-inquiry form", allowed.join() === "/inquiries,/customers,/inquiries/new", allowed.join(" "));
  },

  // ------------------------------------------------------------ people: roles and access
  async c() {
    const admin = new Browser("admin");
    const staff = new Browser("staff");
    const staffDoc = await person(STAFF);
    const promote = await admin.submit("/admin/people", `value="${staffDoc._id}"`, { role: "admin" }, "Change");
    check("changing a role works and signs that person out", promote.text.includes("Role changed to Admin") && (await person(STAFF)).role === "admin" && (await staff.get("/")).path === "/login", promote.text.slice(0, 200));
    const sIn = await signIn(staff, STAFF, state.pw.staff);
    check("after signing in again the new admin sees People", sIn.r.path === "/" && (await staff.get("/admin/people")).path === "/admin/people");
    const removed = await admin.submit("/admin/people", "Remove access");
    check("removing access closes the account and signs the person out at once", removed.text.includes("Access removed") && (await person(STAFF)).status === "disabled" && (await staff.get("/")).path === "/login", removed.text.slice(0, 200));
    const closed = await staff.submit("/login", 'name="password"', { email: STAFF, password: state.pw.staff });
    check("a person with no access can't sign in", closed.path.startsWith("/login?error=1"), closed.path);
    const back = await admin.submit("/admin/people", "Give access back");
    check("'Give access back' reopens the account", back.text.includes("Access given back") && (await person(STAFF)).status === "active");
  },

  // ------------------------------------------------------------ emails, settings, backups, and the backup scripts
  async d() {
    const admin = new Browser("admin");
    const me = await person(ADMIN);
    const emails = await admin.get("/admin/emails");
    const logged = await col("outbox").countDocuments({ kind: { $in: ["signin_code", "invite"] } });
    check("there is no Emails screen, and every email is still logged in the outbox", emails.text.includes("find that page") && logged >= 2, `${emails.text.slice(0, 120)} ${logged}`);
    const settings = await admin.get("/admin/settings");
    check("Settings shows who gets problem alerts", settings.html.includes(`value="${ALERT_TO}"`), settings.text.slice(0, 200));
    const badSave = await admin.submit("/admin/settings", 'name="alertEmails"', { alertEmails: "not-an-address" });
    check("a bad alert address is refused", badSave.text.includes("not an email address"), badSave.text.slice(0, 300));
    const save = await admin.submit("/admin/settings", 'name="alertEmails"', { alertEmails: `Test-Alerts@Example.invalid, ${ALERT_TO}` });
    const s = await col("settings").findOne({ _id: "settings" });
    check("saving alert addresses works and records who saved", save.text.includes("who gets problem alerts") && s.alertEmails.join() === `test-alerts@example.invalid,${ALERT_TO}` && s.updatedBy === me._id, save.text.slice(0, 300));
    const testAlert = await admin.submit("/admin/settings", 'name="alertEmails"', {}, "Send a test alert");
    check("'Send a test alert' answers (on a computer: alerts only go out from the live site)", testAlert.text.includes("No test alert went out") || testAlert.text.includes("Test alert sent"), testAlert.text.slice(0, 300));
    const backups = await admin.get("/admin/backups");
    check("Backups opens", backups.text.includes("Backups are not running here") || backups.text.includes("Back up now"), backups.text.slice(0, 200));
    if (R2) {
      // With the bucket connected, the whole backup round trip can be tried: take one, see it listed, download it, read it.
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const name = `backups/ju-crm-${today}.json.gz`;
      const wasThere = await store.has(name);
      const pressed = await admin.submit("/admin/backups", "Back up now", {}, "Back up now");
      check("'Back up now' takes a backup into the bucket and says how much", /Backed up [\d,]+ records/.test(pressed.text) && (await store.has(name)), pressed.text.slice(0, 300));
      const dl = await fetch(`${BASE}/admin/backups/file?name=${encodeURIComponent(name)}`, { headers: { cookie: admin.header() } });
      const gz = Buffer.from(await dl.arrayBuffer());
      let users = -1;
      try {
        users = JSON.parse(gunzipSync(gz).toString("utf8")).collections?.users?.length ?? -2;
      } catch (e) {
        users = `unreadable: ${e.message}`;
      }
      check("the backup is listed and an admin can download and read it", pressed.html.includes(`name=${encodeURIComponent(name)}`) && dl.status === 200 && dl.headers.get("content-disposition") === `attachment; filename="ju-crm-${today}.json.gz"` && users === 2, `${dl.status} users=${users}`);
      const other = await fetch(`${BASE}/admin/backups/file?name=${encodeURIComponent("packages/x.pdf")}`, { headers: { cookie: admin.header() } });
      await other.arrayBuffer();
      check("the backup download only hands out backups", other.status === 404, other.status);
      // The nightly job itself, when this run was started with a CRON_SECRET (the same one the app was started with).
      const cronSecret = process.env.CRON_SECRET?.trim();
      if (cronSecret) {
        const noKey = await fetch(`${BASE}/api/cron/nightly`);
        await noKey.arrayBuffer();
        const night = await (await fetch(`${BASE}/api/cron/nightly`, { headers: { authorization: `Bearer ${cronSecret}` } })).json();
        check(
          "the nightly job refuses a caller without its secret, and with it takes the backup and proves a file can be saved, read and removed",
          noKey.status === 401 && night.ok === true && night.backup?.name === name && night.problems.length === 0 && (await store.list("health/")).length === 0,
          `${noKey.status} ${JSON.stringify(night)}`,
        );
      }
      if (!wasThere) await store.remove(name);
    }

    const out = run("db:backup", "--", "--out", BACKUP_FILE);
    check("the backup script writes a file with people, settings and emails, and no codes or counters", existsSync(BACKUP_FILE) && /users: 2/.test(out) && /settings: 1/.test(out) && !/tokens|rate_limits/.test(out), out.trim());
    const peek = run("db:restore", "--", "--file", BACKUP_FILE);
    check("the restore script shows what is in a backup without restoring", peek.includes("Nothing restored") && peek.includes("users: 2"), peek.trim());
    run("db:restore", "--", "--file", BACKUP_FILE, "--into", RESTORE_DB, "--yes");
    const restored = client.db(RESTORE_DB);
    const rUser = await restored.collection("users").findOne({ email: ADMIN });
    check("restoring into a new database brings back the same records, dates intact", rUser?._id === me._id && rUser.createdAt instanceof Date && (await restored.collection("users").countDocuments()) === 2 && (await restored.collection("settings").countDocuments()) === 1);
    let refused = "";
    try {
      run("db:restore", "--", "--file", BACKUP_FILE, "--into", RESTORE_DB, "--yes");
    } catch (e) {
      refused = String(e.stderr || e.stdout);
    }
    check("restore refuses to write over existing records unless told to replace", refused.includes("--replace"), refused.trim());
  },

  // ------------------------------------------------------------ customers, inquiries and follow-ups
  async i() {
    const anon = new Browser("anon2");
    const closed = [];
    for (const p of ["/inquiries", "/customers", "/inquiries/new"]) closed.push((await anon.get(p)).path);
    check("not signed in: Inquiries, Customers and the add form send you to the sign-in page", closed.every((p) => p === "/login"), closed.join(" "));

    const { admin, plus, mine, theirs, trip, add } = await crm();

    const home = await admin.get("/");
    check("Follow-ups is the home page, with links to Inquiries and Customers", home.text.includes("Follow-ups") && home.html.includes('href="/inquiries"') && home.html.includes('href="/customers"'), home.text.slice(0, 200));

    // The messages on this form appear through JavaScript, which this test does not run: it checks what was saved.
    await add({ name: "Test Nobody", destinations: "Nowhere (test)" });
    check("an inquiry with no phone and no email is refused (nothing saved)", !(await col("customers").findOne({ name: "Test Nobody" })));
    await add({ name: "Test Nobody", phone: "12", destinations: "Nowhere (test)" });
    check("a phone number that is too short is refused (nothing saved)", !(await col("customers").findOne({ name: "Test Nobody" })));
    await add({ name: "Test Asha Example", phone: "0491 570 006", destinations: "Kerala (test)", dateFrom: "2027-02-10", dateTo: "2027-02-01" });
    check("an end date before the start date is refused (nothing saved)", (await mine()).length === 0);

    const first = await add({
      name: "Test Asha Example", phone: "0491 570 006", email: "Test-Asha@Example.invalid", message: "Hi, we are thinking of Kerala in Jan.\nTwo adults and our daughter.",
      destinations: "Kerala and Goa (test)", dateFrom: "2027-01-10", dateTo: "2027-01-24", datesNote: "flexible", adults: "2", children: "1", budgetAmount: "12000", followUpOn: plus(1), followUpNote: "Send packages",
    });
    const [asha] = await mine();
    const [inq1] = await theirs();
    check("adding an inquiry makes the customer and the inquiry, and opens the inquiry", first.path.startsWith(`/inquiries/${inq1?._id}`) && first.text.includes("Inquiry added."), first.path);
    check("the phone is stored the same way however it is typed, and the email in lower case", asha?.phoneKey === "61491570006" && asha?.phone === "+61 491 570 006" && asha?.email === "test-asha@example.invalid", JSON.stringify(asha));
    check("the inquiry gets a number, starts at New, and blank fields are left out", /^INQ-\d{4,}$/.test(inq1?.inquiryNo ?? "") && inq1.stage === "new" && !("departureCity" in inq1) && Object.values(inq1).every((v) => v !== null), JSON.stringify(inq1));
    check(
      "the inquiry page shows the trip, the customer and a WhatsApp link",
      ["Kerala and Goa (test)", "Test Asha Example", "+61 491 570 006", "10 Jan 2027 to 24 Jan 2027 · flexible (14 nights)", "2 adults, 1 child", "$12,000 in total", "we are thinking of Kerala", "Inquiry added (WhatsApp)", "Send packages"].every((t) => first.text.includes(t)) &&
        first.html.includes("https://wa.me/61491570006"),
      first.text.slice(0, 400),
    );

    await add({ name: "Asha P", phone: "+61 491 570 006", destinations: "Sri Lanka (test)" });
    check("the same phone typed another way is spotted: nothing is added until you choose", (await mine()).length === 1 && (await theirs()).length === 1);
    await add({ name: "Asha P", phone: "0491 570 156", email: "TEST-ASHA@example.invalid", destinations: "Sri Lanka (test)" });
    check("the same email is spotted too", (await mine()).length === 1 && (await theirs()).length === 1);
    const second = await add({ name: "Asha P", phone: "+61 491 570 006", destinations: "Sri Lanka (test)", dupChoice: `use:${asha._id}` });
    const inqs2 = await theirs();
    check("choosing the existing customer adds the inquiry to them", (await mine()).length === 1 && inqs2.length === 2 && inqs2[1].customerId === asha._id && second.text.includes("Test Asha Example"), second.path);
    check("inquiry numbers go up by one", Number(inqs2[1].inquiryNo.slice(4)) === Number(inq1.inquiryNo.slice(4)) + 1, inqs2.map((i) => i.inquiryNo).join());
    await add({ name: "Test Ravi Example", phone: "0491570006", destinations: "Bali (test)", dupChoice: "new" });
    check("choosing 'a different person' makes a second customer with the same phone", (await mine()).length === 2 && (await theirs()).length === 3);
    const forAsha = await admin.submit(`/inquiries/new?customer=${asha._id}`, 'name="destinations"', { ...trip, destinations: "Singapore (test)", followUpOn: "" });
    check("an inquiry added from a customer's page goes to that customer, with no follow-up when the date is left empty", (await theirs()).filter((i) => i.customerId === asha._id).length === 3 && !(await theirs()).at(-1).followUpOn, forAsha.path);
  },

  // ------------------------------------------------------------ inquiry lists, search and stages
  async j() {
    const { admin, section, inq1, inquiry, page1 } = await crm();
    const list = await admin.get("/inquiries?tab=new");
    check("Inquiries lists the new ones under New, newest change first", list.text.includes("Kerala and Goa (test)") && list.text.indexOf("Singapore (test)") < list.text.indexOf("Kerala and Goa (test)"), list.text.slice(0, 300));
    const tabs = await admin.get("/inquiries");
    // The page arrives in parts, so a link can be in the HTML twice: each tab is counted once.
    const tabNames = [...new Set([...tabs.html.matchAll(/<a[^>]*href="\/inquiries\?tab=([a-z_]+)"[^>]*>([^<(]+)</g)].map((m) => `${m[1]}:${m[2].trim()}`))];
    check("Inquiries has the tabs New, Open, Won, Lost and All, opens on Open, and has no Approved or Travelled", tabNames.join() === "new:New,open:Open,won:Won,lost:Lost,all:All" && /aria-label="Which inquiries"/.test(tabs.html) && !tabs.text.includes("Kerala and Goa (test)") && !tabs.text.includes("Approved") && !tabs.text.includes("Travelled"), `${tabNames.join()} | ${tabs.text.slice(0, 200)}`);
    const byPhone = await admin.get("/inquiries?q=0491+570+006");
    const byPlace = await admin.get("/inquiries?q=kerala");
    const byNo = await admin.get(`/inquiries?q=${inq1.inquiryNo}`);
    const none = await admin.get("/inquiries?q=zzzz-no-such");
    check("search finds an inquiry by phone, by place and by number, and says when nothing matches", byPhone.text.includes("Kerala and Goa (test)") && byPlace.text.includes("Kerala and Goa (test)") && !byPlace.text.includes("Bali (test)") && byNo.text.includes("Kerala and Goa (test)") && none.text.includes("Nothing matches"));

    // ---- stages
    const moved = await admin.submit(page1, 'name="stage"', { stage: "packages_sent" });
    check("moving the stage is saved and written in the history", moved.text.includes("Stage changed.") && moved.text.includes("Stage: New → Packages sent.") && (await inquiry()).stage === "packages_sent", moved.text.slice(0, 200));
    const waiting = await admin.get("/");
    check("Follow-ups shows it under Waiting on customer", section(waiting, "Waiting on customer").includes("Kerala and Goa (test)"), waiting.text.slice(0, 300));
    const noReason = await admin.submit(page1, 'name="reason"', {});
    check("marking as lost needs a reason", noReason.text.includes("Choose why it was lost.") && (await inquiry()).stage === "packages_sent", noReason.text.slice(0, 200));
    const lost = await admin.submit(page1, 'name="reason"', { reason: "price", note: "Wanted under 10k" });
    const lostDoc = await inquiry();
    check("marking as lost records the reason and drops the follow-up", lost.text.includes("Marked as lost: Too expensive. Wanted under 10k") && lostDoc.stage === "lost" && lostDoc.lost.reason === "price" && !lostDoc.followUpOn && lost.text.includes("This inquiry is closed"), lost.text.slice(0, 300));
    const lostTab = await admin.get("/inquiries?tab=lost");
    const openTab = await admin.get("/inquiries");
    check("a lost inquiry moves from the Open list to the Lost list", lostTab.text.includes("Kerala and Goa (test)") && !openTab.text.includes("Kerala and Goa (test)"));
    const reopened = await admin.submit(page1, 'name="stage"', { stage: "new" });
    const reDoc = await inquiry();
    check("a lost inquiry can be reopened, which forgets the reason", reopened.text.includes("Reopened: Lost → New.") && reDoc.stage === "new" && !reDoc.lost, reopened.text.slice(0, 200));
  },

  // ------------------------------------------------------------ follow-up days, notes and edits
  async k() {
    const { admin, today, plus, trip, section, inq1, inquiry, page1 } = await crm();
    const undated = await admin.get("/");
    check("an inquiry that is your move with no follow-up day is listed as easy to forget", section(undated, "Your move, no follow-up date").includes("Kerala and Goa (test)"), undated.text.slice(0, 300));
    const past = await admin.submit(page1, 'name="on"', { on: plus(-1), note: "x" });
    check("a follow-up day in the past is refused", past.text.includes("The follow-up date is in the past.") && !(await inquiry()).followUpOn, past.text.slice(0, 200));
    const due = await admin.submit(page1, 'name="on"', { on: today, note: "Call Asha" });
    check("a follow-up for today is saved and written in the history", due.text.includes("Follow-up saved.") && due.text.includes("Call Asha") && (await inquiry()).followUpOn === today, due.text.slice(0, 200));
    const newTab = await admin.get("/inquiries?tab=new");
    const openTab = await admin.get("/inquiries?tab=open");
    check(
      "logging a follow-up is the first thing done on it, so the New inquiry becomes Open, shown as In discussion",
      (await inquiry()).stage === "in_discussion" && due.text.includes("Stage: New → In discussion.") && !newTab.text.includes("Kerala and Goa (test)") && openTab.text.includes("Kerala and Goa (test)") && openTab.text.includes("In discussion"),
      `${(await inquiry()).stage} | ${openTab.text.slice(0, 200)}`,
    );
    const dueHome = await admin.get("/");
    check("Follow-ups shows it under Due today", section(dueHome, "Due today").includes("Kerala and Goa (test)") && !section(dueHome, "Overdue").includes("Kerala and Goa (test)"), dueHome.text.slice(0, 300));
    await col("inquiries").updateOne({ _id: inq1._id }, { $set: { followUpOn: plus(-3) } }); // as if three days had passed
    const overdueHome = await admin.get("/");
    check("three days later it is under Overdue, saying so", section(overdueHome, "Overdue").includes("Kerala and Goa (test)") && section(overdueHome, "Overdue").includes("3 days overdue"), overdueHome.text.slice(0, 300));
    const cleared = await admin.submit(page1, 'name="on"', {}, "Clear");
    check("the follow-up can be cleared", cleared.text.includes("Follow-up cleared.") && !(await inquiry()).followUpOn, cleared.text.slice(0, 200));

    // ---- notes and edits
    const noted = await admin.submit(page1, 'name="text"', { text: "Called, left a message.\nWants to add Munnar." });
    const lastNote = (await col("activity").find({ inquiryId: inq1._id, kind: "note" }).toArray()).at(-1);
    check("a note is added to the history with who wrote it", noted.text.includes("Note added.") && noted.text.includes("Wants to add Munnar.") && lastNote?.byName === "Test Admin", noted.text.slice(0, 200));
    await admin.submit(`${page1}/edit`, 'name="destinations"', { ...trip, destinations: "Kerala and Goa (test)", dateFrom: "2027-01-12", dateTo: "2027-01-24", adults: "2", children: "1", budgetAmount: "", message: "Hi, we are thinking of Kerala in Jan.\nTwo adults and our daughter." });
    const edited = await inquiry();
    const editLog = (await col("activity").find({ inquiryId: inq1._id, kind: "edited" }).toArray()).at(-1);
    check("editing saves the changes, clears a field left empty, and the history names what changed", edited.dateFrom === "2027-01-12" && !("budget" in edited) && !("datesNote" in edited) && editLog?.text === "Details changed: dates, budget.", JSON.stringify({ edited, editLog }));
  },

  // ------------------------------------------------------------ the customer's page, travellers, the customer list
  async l() {
    const { admin, today, trip, inquiry, customer, page1, cPage } = await crm();
    const cust = await admin.get(cPage);
    check("the customer's page lists their three inquiries", ["Kerala and Goa (test)", "Sri Lanka (test)", "Singapore (test)"].every((t) => cust.text.includes(t)) && !cust.text.includes("Bali (test)"), cust.text.slice(0, 300));
    const saved = await admin.submit(cPage, 'name="suburb"', { name: "Test Asha Example", phone: "+61 491 570 006", email: "test-asha@example.invalid", suburb: "Parramatta", notes: "Vegetarian." });
    check("saving the customer's details works, and says the phone is shared", saved.text.includes("Saved. The same phone or email is also on Test Ravi Example.") && (await customer()).suburb === "Parramatta", saved.text.slice(0, 200));
    const badPhone = await admin.submit(cPage, 'name="suburb"', { name: "Test Asha Example", phone: "123", email: "test-asha@example.invalid" });
    check("a bad phone number is refused on the customer's page", badPhone.text.includes("That phone number doesn't look right.") && (await customer()).phoneKey === "61491570006", badPhone.text.slice(0, 200));
    const noContact = await admin.submit(cPage, 'name="suburb"', { name: "Test Asha Example", phone: "", email: "" });
    check("a customer must keep a phone or an email", noContact.text.includes("Keep a phone number or an email") && (await customer()).phoneKey === "61491570006", noContact.text.slice(0, 200));
    const noFirst = await admin.submit(cPage, "Add traveller", { firstName: " ", lastName: "Example", relation: "Daughter" });
    check("a traveller needs a first name", noFirst.text.includes("Enter the traveller's first name.") && (await customer()).travellers.length === 0, noFirst.text.slice(0, 200));
    const added = await admin.submit(cPage, "Add traveller", { firstName: "Test", lastName: "Meera", relation: "Daughter", age: "8" });
    const meera = (await customer()).travellers[0];
    check("a traveller is added with a first and a last name and the day their age was given", added.text.includes("Test Meera added.") && meera?.firstName === "Test" && meera.lastName === "Meera" && meera.name === "Test Meera" && meera?.age === 8 && meera?.ageNotedOn === today && meera?.relation === "Daughter", JSON.stringify(meera));
    await admin.submit(`${page1}/edit`, 'name="destinations"', { ...trip, destinations: "Kerala and Goa (test)", dateFrom: "2027-01-12", dateTo: "2027-01-24", adults: "2", children: "1", travellerIds: meera.id });
    const withMeera = await admin.get(page1);
    check("a traveller picked on an inquiry shows on it", withMeera.text.includes("Test Meera (Daughter), 8") && (await inquiry()).travellerIds.join() === meera.id, withMeera.text.slice(0, 300));
    const renamed = await admin.submit(cPage, `value="${meera.id}"`, { firstName: "Test Meera", lastName: "Example", relation: "Daughter", age: "8" }, "Save");
    const meera2 = (await customer()).travellers[0];
    const cPage2 = await admin.get(cPage);
    check("a traveller can be changed; the day their age was given stays when the age is the same", renamed.text.includes("Test Meera Example saved.") && meera2.name === "Test Meera Example" && meera2.firstName === "Test Meera" && meera2.lastName === "Example" && /name="firstName"[^>]*value="Test Meera"/.test(cPage2.html) && meera2.ageNotedOn === today && meera2.id === meera.id);
    const removed = await admin.submit(cPage, `value="${meera.id}"`, {}, "Remove");
    check("removing a traveller also takes them off their inquiries", removed.text.includes("Traveller removed.") && (await customer()).travellers.length === 0 && (await inquiry()).travellerIds.length === 0, removed.text.slice(0, 200));

    const customers = await admin.get("/customers?q=test+asha");
    check("Customers finds them by name and shows how many inquiries are open", customers.text.includes("Test Asha Example") && customers.text.includes("3 open") && !customers.text.includes("Test Ravi Example"), customers.text.slice(0, 300));
    const byDigits = await admin.get("/customers?q=0491570006");
    check("Customers finds both people who share the phone", byDigits.text.includes("Test Asha Example") && byDigits.text.includes("Test Ravi Example"));
    const missing = [await admin.get("/customers/000000000000000000000000"), await admin.get("/inquiries/000000000000000000000000"), await admin.get("/inquiries/not-an-id")];
    // The "We couldn't find that" message is drawn by JavaScript; without it the page carries this marker and no record.
    check("a customer or inquiry that does not exist is answered as not found", missing.every((m) => m.html.includes("NEXT_HTTP_ERROR_FALLBACK;404") && !m.text.includes("Test Asha")), missing.map((m) => m.text.slice(-120)).join(" | "));
  },

  // ------------------------------------------------------------ suppliers
  async m() {
    const anon = new Browser("anon2");
    const closed = [];
    for (const p of ["/suppliers", "/packages", "/packages/new"]) closed.push((await anon.get(p)).path);
    check("not signed in: Suppliers, Packages and the add-package form send you to the sign-in page", closed.every((p) => p === "/login"), closed.join(" "));
    const { admin } = await crm();
    const mine = () => col("suppliers").find({ name: /\(test\)$/ }).sort({ createdAt: 1 }).toArray();
    const base = { name: "Test Kerala Partners (test)", country: "India", covers: "Kerala, Goa", contactName: "Test Ravi", phone: "+91 98765 43210", email: "Test-Supplier@Example.invalid", currency: "inr", notes: "Quick on hotels." };

    const page = await admin.get("/suppliers");
    check("Suppliers opens, with the add form", page.text.includes("Add a supplier") && page.html.includes('href="/suppliers"'), page.text.slice(0, 200));
    const shut = await admin.get("/suppliers");
    check("on Suppliers, adding one is a header button that opens its own page", shut.html.includes('href="/suppliers/new"') && shut.text.includes("+ Add a supplier") && !shut.html.includes('name="currency"'), shut.text.slice(0, 200));
    const badCurrency = await admin.submit("/suppliers/new", 'name="currency"', { ...base, currency: "RUPEES" });
    check("a currency that is not a three-letter code is refused", badCurrency.text.includes("three-letter code") && (await mine()).length === 0, badCurrency.text.slice(0, 200));
    const badPhone = await admin.submit("/suppliers/new", 'name="currency"', { ...base, phone: "12" });
    check("a bad phone number is refused", badPhone.text.includes("That phone number doesn't look right.") && (await mine()).length === 0, badPhone.text.slice(0, 200));
    const added = await admin.submit("/suppliers/new", 'name="currency"', base);
    const [sup] = await mine();
    check("adding a supplier opens their page", added.path.startsWith(`/suppliers/${sup?._id}`) && added.text.includes("Test Kerala Partners (test) added."), added.path);
    check("the currency is stored in capitals, the phone with its country code, the email in lower case", sup?.currency === "INR" && sup?.phoneKey === "919876543210" && sup?.email === "test-supplier@example.invalid" && sup?.active === true && Object.values(sup).every((v) => v !== null), JSON.stringify(sup));
    check("the supplier's page has a WhatsApp link", added.html.includes("https://wa.me/919876543210"));
    const saved = await admin.submit(`/suppliers/${sup._id}`, 'name="currency"', { ...base, country: "", currency: "LKR", active: "no" });
    const after = await col("suppliers").findOne({ _id: sup._id });
    check("saving changes works; a field left empty is cleared; a supplier can be marked no longer used", saved.text.includes("Saved.") && after.currency === "LKR" && !("country" in after) && after.active === false, JSON.stringify(after));
    const list = await admin.get("/suppliers?q=kerala");
    const none = await admin.get("/suppliers?q=zzzz-no-such");
    check("search finds a supplier by place, shows 'No longer used', and says when nothing matches", list.text.includes("Test Kerala Partners (test)") && list.text.includes("No longer used") && none.text.includes("No supplier matches"));
    await admin.submit(`/suppliers/${sup._id}`, 'name="currency"', { ...base, active: "yes" });
    check("a supplier can be brought back into use", (await col("suppliers").findOne({ _id: sup._id })).active === true);
    const missing = await admin.get("/suppliers/000000000000000000000000");
    check("a supplier that does not exist is answered as not found", missing.html.includes("NEXT_HTTP_ERROR_FALLBACK;404"));
  },

  // ------------------------------------------------------------ packages, their files, and packages sent on an inquiry
  async n() {
    const { admin } = await crm();
    const mine = () => col("packages").find({ name: /\(test\)$/ }).sort({ createdAt: 1 }).toArray();
    const pdf = (name = "Bali Beaches 6N.PDF") => new File([`%PDF-1.4\n% flow test ${randomBytes(4).toString("hex")}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`], name, { type: "application/pdf" });
    const docx = () => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04]), "....[Content_Types].xml....word/document.xml...."], "Sri Lanka.docx", { type: "application/octet-stream" });
    const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])], "map.png", { type: "image/png" });
    const save = (p, fields) => admin.submit(p, 'name="destinations"', fields);

    const page = await admin.get("/packages");
    check("Packages opens", page.text.includes("Ready-made itineraries") && page.html.includes('href="/packages/new"'), page.text.slice(0, 200));
    // The messages on this form appear through JavaScript, which this test does not run: it checks what was saved.
    await save("/packages/new", { name: "Test Nowhere (test)", destinations: "" });
    check("a package with no places is refused (nothing saved)", (await mine()).length === 0);

    const typed = await save("/packages/new", {
      name: "Test Kerala Backwaters (test)", destinations: "Kochi, Munnar, Alleppey, Kerala", nights: "7", summary: "Hills, tea and a night on a houseboat.", notes: "Best October to March.",
      dayTitle: ["Arrive in Kochi", "", "Munnar"], dayText: ["Meet at the airport.\nEvening at Fort Kochi.", "", "Drive to the hills."],
    });
    const [kerala] = await mine();
    check("a typed package is added and opened", typed.path.startsWith(`/packages/${kerala?._id}`) && typed.text.includes("Package added."), typed.path);
    check("empty days are dropped, blank fields are left out, and it starts as offered", kerala?.days.length === 2 && kerala.days[1].title === "Munnar" && kerala.nights === 7 && kerala.active === true && !("file" in kerala) && Object.values(kerala).every((v) => v !== null), JSON.stringify(kerala));
    check("the package page reads day by day, with no file", ["Day 1: Arrive in Kochi", "Evening at Fort Kochi.", "Day 2: Munnar", "Hills, tea and a night on a houseboat.", "7 nights", "Best October to March."].every((t) => typed.text.includes(t)) && !typed.text.includes("Download to send"), typed.text.slice(0, 300));

    const form = await admin.get("/packages/new");
    if (form.text.includes("file storage is not connected")) {
      // How the live site behaves until its file storage is connected.
      await save("/packages/new", { name: "Test Bali Beaches (test)", destinations: "Bali", file: pdf() });
      check("with no file storage, the form says so and an upload is refused (nothing saved)", (await mine()).length === 1);
    } else {
      const withFile = await save("/packages/new", { name: "Test Bali Beaches (test)", destinations: "Bali", nights: "6", file: pdf() });
      const bali = (await mine())[1];
      check("a package can be added as a file; the file gets a tidy name", withFile.text.includes("Package added.") && bali?.file?.type === "application/pdf" && bali.file.name === "Bali-Beaches-6N.pdf" && bali.file.size > 20 && (await store.has(bali.file.key)), `${JSON.stringify(bali?.file)} in ${store.name}`);
      check("its page offers Open and Download to send", withFile.text.includes("Bali-Beaches-6N.pdf") && withFile.html.includes(`/packages/${bali._id}/file?download=1`) && withFile.text.includes("Open"));
      const inline = await fetch(`${BASE}/packages/${bali._id}/file`, { headers: { cookie: admin.header() } });
      const body = Buffer.from(await inline.arrayBuffer());
      const kept = await store.read(bali.file.key);
      const dl = await fetch(`${BASE}/packages/${bali._id}/file?download=1`, { headers: { cookie: admin.header() } });
      await dl.arrayBuffer();
      check(
        "a signed-in person gets the file back exactly, opened in the browser or downloaded, never guessed at or stored",
        inline.status === 200 && inline.headers.get("content-type") === "application/pdf" && inline.headers.get("content-disposition").startsWith("inline") && kept !== null && body.equals(kept) &&
          dl.headers.get("content-disposition") === 'attachment; filename="Bali-Beaches-6N.pdf"' && inline.headers.get("x-content-type-options") === "nosniff" && inline.headers.get("cache-control").includes("no-store"),
        `${inline.status} ${inline.headers.get("content-disposition")} | ${dl.headers.get("content-disposition")}`,
      );
      const anon = await fetch(`${BASE}/packages/${bali._id}/file`, { redirect: "manual" });
      const anonBody = await anon.text();
      check("someone who is not signed in does not get the file", anon.status >= 300 && anon.status < 400 && !anonBody.includes("%PDF"), anon.status);

      await save("/packages/new", { name: "Test Fake File (test)", destinations: "Nowhere", file: new File(["<html><script>alert(1)</script>"], "itinerary.pdf", { type: "application/pdf" }) });
      check("a file that only claims to be a PDF is refused (nothing saved)", (await mine()).length === 2);
      const word = await save("/packages/new", { name: "Test Sri Lanka Circuit (test)", destinations: "Sri Lanka", file: docx() });
      const lanka = (await mine())[2];
      const wordGet = await fetch(`${BASE}/packages/${lanka._id}/file`, { headers: { cookie: admin.header() } });
      await wordGet.arrayBuffer();
      check("a Word file is accepted, and is always downloaded, never opened in the browser", word.text.includes("Package added.") && lanka.file.name === "Sri-Lanka.docx" && wordGet.headers.get("content-disposition").startsWith("attachment") && !word.html.includes(`href="/packages/${lanka._id}/file"`), wordGet.headers.get("content-disposition"));

      const oldKey = bali.file.key;
      const replaced = await save(`/packages/${bali._id}/edit`, { name: "Test Bali Beaches (test)", destinations: "Bali, Ubud", nights: "6", active: "yes", file: png() });
      const bali2 = await col("packages").findOne({ _id: bali._id });
      check("a new file replaces the old one, which is removed from storage", replaced.text.includes("Saved.") && bali2.file.type === "image/png" && bali2.file.key !== oldKey && (await store.has(bali2.file.key)) && !(await store.has(oldKey)) && bali2.destinations === "Bali, Ubud", JSON.stringify(bali2.file));
      await save(`/packages/${bali._id}/edit`, { name: "Test Bali Beaches (test)", destinations: "Bali, Ubud", active: "no", removeFile: "1" });
      const bali3 = await col("packages").findOne({ _id: bali._id });
      check("the file can be taken away, a field left empty is cleared, and a package can be marked no longer offered", !("file" in bali3) && !(await store.has(bali2.file.key)) && !("nights" in bali3) && bali3.active === false, JSON.stringify(bali3));
    }

    const list = await admin.get("/packages?q=munnar");
    const none = await admin.get("/packages?q=zzzz-no-such");
    check("search finds a package by place and says when nothing matches", list.text.includes("Test Kerala Backwaters (test)") && list.text.includes("2 days typed") && !list.text.includes("Test Bali") && none.text.includes("No package matches"));
  },

  // ------------------------------------------------------------ packages sent on an inquiry
  async o() {
    const { admin, add, plus } = await crm();
    const save = (p, fields) => admin.submit(p, 'name="destinations"', fields);
    const kerala = await col("packages").findOne({ name: "Test Kerala Backwaters (test)" });
    await add({ name: "Test Priya Example", phone: "0491 570 157", destinations: "Kerala in January (test)", followUpOn: plus(1) });
    const customer = await col("customers").findOne({ phoneKey: "61491570157" });
    const inq = await col("inquiries").findOne({ customerId: customer._id });
    const iPage = `/inquiries/${inq._id}`;
    const before = await admin.get(iPage);
    const offered = before.html.split("<form").find((f) => f.includes('name="packageIds"')) ?? "";
    check("the inquiry offers the package for the same place, marked as such, and not one that is no longer offered", offered.includes("Test Kerala Backwaters (test)") && textOf(offered).includes("Same place") && !offered.includes("Test Bali Beaches (test)") && before.text.includes("None sent yet."), textOf(offered).slice(0, 300));
    const nothing = await admin.submit(iPage, 'name="packageIds"', {});
    check("marking as sent with nothing ticked is refused", nothing.text.includes("Tick the packages you sent.") && !(await col("inquiries").findOne({ _id: inq._id })).packagesSent, nothing.text.slice(0, 200));
    const sent = await admin.submit(iPage, 'name="packageIds"', { packageIds: kerala._id });
    const afterSent = await col("inquiries").findOne({ _id: inq._id });
    check("ticking a package records it and moves a New inquiry to Packages sent", sent.text.includes("Noted: Test Kerala Backwaters (test) was sent.") && afterSent.packagesSent.length === 1 && afterSent.packagesSent[0].name === "Test Kerala Backwaters (test)" && afterSent.stage === "packages_sent", sent.text.slice(0, 200));
    check("the history shows the packages and the stage change", sent.text.includes("Packages sent: Test Kerala Backwaters (test).") && sent.text.includes("Stage: New → Packages sent."));
    await save(`/packages/${kerala._id}/edit`, { name: "Test Kerala Hills and Backwaters (test)", destinations: "Kochi, Munnar, Alleppey, Kerala", nights: "7", active: "yes", dayTitle: ["Arrive in Kochi"], dayText: ["Meet at the airport."] });
    const again = await admin.submit(iPage, 'name="packageIds"', { packageIds: kerala._id });
    const afterAgain = await col("inquiries").findOne({ _id: inq._id });
    check("sending again is recorded again; the first keeps the name the package had then", again.text.includes("was sent.") && afterAgain.packagesSent.length === 2 && afterAgain.packagesSent[0].name === "Test Kerala Backwaters (test)" && afterAgain.packagesSent[1].name === "Test Kerala Hills and Backwaters (test)" && afterAgain.stage === "packages_sent");
    await admin.submit(iPage, 'name="reason"', { reason: "no_reply" });
    const closed = await admin.get(iPage);
    check("a closed inquiry keeps its list of packages sent but offers none to tick", closed.text.includes("Test Kerala Backwaters (test)") && !closed.html.includes('name="packageIds"'));
  },

  // ------------------------------------------------------------ rounds: suppliers asked, versions for the customer (p to v in turn)
  async p() {
    const { admin, add } = await crm();
    await admin.submit("/suppliers/new", 'name="currency"', { name: "Test Rounds Supplier (test)", country: "India", covers: "Karnataka, Kerala", currency: "INR" });
    await add({ name: "Test Rounds Example", phone: "0491 570 110", destinations: "Karnataka and Kerala (test)" });
    const { plus, section, supplier, iPage, inq, requests } = await rounds();
    const start = await admin.get(iPage);
    check("a new inquiry shows the two lists empty, and offers suppliers that are still used", !!supplier && start.text.includes("Nothing asked yet.") && start.text.includes("None made yet.") && start.html.includes(`value="${supplier?._id}"`) && start.text.includes("your move"), start.text.slice(0, 200));

    // ---- asking a supplier
    const future = await admin.submit(iPage, 'name="supplierId"', { supplierId: supplier._id, asked: "x", sentOn: plus(1) });
    check("a request dated in the future is refused (nothing saved)", future.text.includes("can't be in the future") && (await requests()).length === 0, future.text.slice(0, 200));
    const asked = await admin.submit(iPage, 'name="supplierId"', { supplierId: supplier._id, asked: "12 nights from 26 Dec, 4 people, 2 rooms.", sentOn: plus(-3) });
    const [r1] = await requests();
    const i = await inq();
    check("asking a supplier is recorded and the inquiry moves to With supplier, waiting on them", asked.text.includes("Noted: Test Rounds Supplier (test) was asked.") && r1?.status === "open" && r1.purpose === "itinerary" && r1.supplierName === "Test Rounds Supplier (test)" && i.stage === "with_supplier" && i.openRequests === 1 && asked.text.includes("waiting on supplier"), `${asked.text.slice(0, 200)} ${JSON.stringify(r1)}`);
    check("the request shows what was asked and how long it has waited", asked.text.includes("You asked: 12 nights from 26 Dec, 4 people, 2 rooms.") && asked.text.includes("waiting 3 days"), asked.text.slice(0, 300));
    const home = await admin.get("/");
    check("Follow-ups lists it under Waiting on supplier", section(home, "Waiting on supplier").includes("Karnataka and Kerala (test)") && !section(home, "Your move").includes("Karnataka and Kerala (test)"));
  },

  async q() {
    const { admin, plus, today, section, iPage, inq, requests, pdf } = await rounds();
    const empty = await admin.submit(iPage, 'name="backOn"', { backOn: today });
    check("an answer with no file and no note is refused", empty.text.includes("Add their file, or a line about what came back.") && (await requests())[0].status === "open", empty.text.slice(0, 200));
    const early = await admin.submit(iPage, 'name="backOn"', { backOn: plus(-5), note: "x" });
    check("an answer dated before the request is refused", early.text.includes("can't be before the day it was sent") && (await requests())[0].status === "open", early.text.slice(0, 200));
    const sinceBefore = (await inq()).stageSince.getTime();
    const filesOn = !empty.text.includes("file storage is not connected");
    const answer = await admin.submit(iPage, 'name="backOn"', { backOn: plus(-1), note: "Two hotel options, price for 4 people.", ...(filesOn ? { file: pdf("FINAL Karnataka Kerala Skeletal Itinerary.pdf") } : {}) });
    const [r1b] = await requests();
    const i = await inq();
    check(
      "the supplier's answer is saved with their file, and the move comes back to us without the stage changing",
      answer.text.includes("answer is saved. Your move.") && r1b.status === "answered" && r1b.backOn === plus(-1) && r1b.answerNote === "Two hotel options, price for 4 people." && i.stage === "with_supplier" && i.openRequests === 0 && answer.text.includes("your move since today") && i.stageSince.getTime() > sinceBefore &&
        (!filesOn || (r1b.file?.name === "FINAL-Karnataka-Kerala-Skeletal-Itinerary.pdf" && (await store.has(r1b.file.key)))),
      `${answer.text.slice(0, 200)} ${JSON.stringify(r1b)}`,
    );
    check("the request reads: answered, how long it took, what came back", answer.text.includes("answered") && answer.text.includes("(2 days)") && answer.text.includes("Came back: Two hotel options, price for 4 people."));
    const home = await admin.get("/");
    check("Follow-ups now lists it under Your move, not Waiting on supplier", section(home, "Your move").includes("Karnataka and Kerala (test)") && !section(home, "Waiting on supplier").includes("Karnataka and Kerala (test)"));
    if (filesOn) {
      const mineGet = await fetch(`${BASE}${iPage}/requests/${r1b._id}/file`, { headers: { cookie: admin.header() } });
      const body = Buffer.from(await mineGet.arrayBuffer());
      const anon = await fetch(`${BASE}${iPage}/requests/${r1b._id}/file`, { redirect: "manual" });
      const anonBody = await anon.text();
      const wrong = await fetch(`${BASE}/inquiries/${"0".repeat(24)}/requests/${r1b._id}/file`, { headers: { cookie: admin.header() } });
      await wrong.arrayBuffer();
      check("the supplier's file comes back exactly to someone signed in, and not to anyone else or under another inquiry", mineGet.status === 200 && body.equals(await store.read(r1b.file.key)) && mineGet.headers.get("content-type") === "application/pdf" && anon.status >= 300 && anon.status < 400 && !anonBody.includes("%PDF") && wrong.status === 404, `${mineGet.status} ${anon.status} ${wrong.status}`);
    }
  },

  async r() {
    const { admin, today, iPage, inq, requests, versions, pdf } = await rounds();
    const [r1b] = await requests();
    let i;
    const filesOn = !(await admin.get(iPage)).text.includes("file storage is not connected");
    await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Karnataka and Kerala" }, "Save");
    check("a version with no file and no note is refused", (await versions()).length === 0);
    const draft = await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Karnataka and Kerala, 22 nights", note: "Two hotel options.", fromRequestId: r1b._id, ...(filesOn ? { file: pdf("Kerala+Karnataka itinerary.pdf") } : {}) });
    let [v1] = await versions();
    i = await inq();
    check(
      "a version is saved as Itinerary v1, not sent yet, made from the supplier's answer",
      draft.text.includes("Itinerary v1 is saved, not sent yet.") && v1?.no === 1 && v1.kind === "itinerary" && v1.status === "draft" && v1.fromRequestId === r1b._id && i.stage === "with_supplier" && i.openVersions === 0 && draft.text.includes("Made from Test Rounds Supplier (test)") &&
        (!filesOn || (v1.file?.name === "Kerala-Karnataka-itinerary.pdf" && (await store.has(v1.file.key)))),
      `${draft.text.slice(0, 200)} ${JSON.stringify(v1)}`,
    );
    const sent = await admin.submit(iPage, "The day you sent it", { sentOn: today });
    [v1] = await versions();
    i = await inq();
    check("marking it as sent moves the inquiry to With customer, waiting on them", sent.text.includes("Itinerary v1 is marked as sent.") && v1.status === "sent" && v1.sentOn === today && i.stage === "with_customer" && i.openVersions === 1 && sent.text.includes("waiting on customer") && !sent.html.includes("Discard it"), sent.text.slice(0, 200));
    const noText = await admin.submit(iPage, 'name="answer"', { answer: "changes", on: today });
    check("'asked for changes' needs to say what", noText.text.includes("Say what they want changed.") && (await versions())[0].status === "sent", noText.text.slice(0, 200));
    const changes = await admin.submit(iPage, 'name="answer"', { answer: "changes", text: "Swap the Munnar hotel.", on: today });
    [v1] = await versions();
    i = await inq();
    check("the customer's changes are recorded and the move comes back to us", changes.text.includes("asked for changes to Itinerary v1. Your move.") && v1.status === "changes" && v1.answer === "Swap the Munnar hotel." && i.stage === "with_customer" && i.openVersions === 0 && changes.text.includes("your move") && changes.text.includes("They want: Swap the Munnar hotel."), changes.text.slice(0, 200));
  },

  async s() {
    const { admin, today, iPage, inq, versions, history, pdf } = await rounds();
    let i;
    const filesOn = !(await admin.get(iPage)).text.includes("file storage is not connected");
    const second = await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Karnataka and Kerala, 22 nights", note: "Munnar hotel swapped.", send: "yes", via: "link" }, "Save");
    let all = await versions();
    check("with send ticked, one save does both: Itinerary v2 is with the customer", second.text.includes("Itinerary v2 is saved and marked as sent today.") && all.length === 2 && all[1].no === 2 && all[1].status === "sent" && all[1].sentOn === today && (await inq()).openVersions === 1, second.text.slice(0, 200));
    await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Karnataka and Kerala, 21 nights", note: "One night less in Kochi.", send: "yes", via: "link" }, "Save");
    all = await versions();
    check("sending a newer version replaces an older one the customer never answered", all.length === 3 && all[1].status === "replaced" && all[2].status === "sent" && (await inq()).openVersions === 1 && (await history()).some((h) => h.includes("It replaces Itinerary v2")), JSON.stringify(all.map((v) => v.status)));
    if (filesOn) {
      await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Thrown away", file: pdf("Wrong file.pdf") }, "Save");
      const wrongOne = (await versions())[3];
      const gone = await admin.submit(iPage, "Discard it", {});
      const after = (await versions())[3];
      check("a version made by mistake can be discarded before sending; its file is removed", gone.text.includes("Itinerary v4 is discarded.") && after.status === "discarded" && !after.file && !(await store.has(wrongOne.file.key)) && (await inq()).openVersions === 1, `${gone.text.slice(0, 200)} ${JSON.stringify(after)}`);
    }
    const yes = await admin.submit(iPage, 'name="answer"', { answer: "accepted", text: "Go ahead and price it.", on: today });
    i = await inq();
    check("the customer accepting an itinerary moves the inquiry to Itinerary agreed, our move", yes.text.includes("the customer accepted Itinerary v3.") && (await versions())[2].status === "accepted" && i.stage === "itinerary_agreed" && i.openVersions === 0 && yes.text.includes("your move"), yes.text.slice(0, 200));
  },

  async t() {
    const { admin, today, supplier, iPage, inq, requests, versions } = await rounds();
    const price = await admin.submit(iPage, 'name="supplierId"', { supplierId: supplier._id, sentOn: today });
    const r2 = (await requests())[1];
    check("after the itinerary is agreed, a new request is for a price and moves the inquiry to Quote requested", r2?.purpose === "price" && (await inq()).stage === "quote_requested" && price.text.includes("asked for a price"), JSON.stringify(r2));
    await admin.submit(iPage, 'name="backOn"', { backOn: today, note: "INR 767,856 for 4 people including GST." });

    // The usual markup lives in Settings; a new quote starts with it.
    const before = await col("settings").findOne({ _id: "settings" });
    const typo = await admin.submit("/admin/settings", 'name="alertEmails"', { alertEmails: (before.alertEmails ?? []).join(", "), markupPct: "twelve" });
    check("a usual markup that is not a number is refused", typo.text.includes("The usual markup is a percentage") && (await col("settings").findOne({ _id: "settings" })).markupPct === before.markupPct, typo.text.slice(0, 200));
    const saved = await admin.submit("/admin/settings", 'name="alertEmails"', { alertEmails: (before.alertEmails ?? []).join(", "), markupPct: "12" });
    check("the usual markup is saved in Settings", saved.text.includes("the usual markup") && (await col("settings").findOne({ _id: "settings" })).markupPct === 12, saved.text.slice(0, 200));

    const quote = await admin.submit(iPage, 'name="kind"', { kind: "quote", title: "Karnataka and Kerala, 21 nights", note: "Two hotel grades.", fromRequestId: r2._id, send: "yes", via: "link" }, "Save");
    const q = (await versions()).at(-1);
    check(
      "a quote is saved unsent and goes straight on to its prices page, which starts with the usual markup and the supplier's currency",
      q.kind === "quote" && q.status === "draft" && (await inq()).stage === "quote_requested" && quote.path.startsWith(`${iPage}/versions/${q._id}/prices`) && quote.text.includes(`Quote v${q.no} is saved. Now set its prices.`) && /name="markupPct"[^>]*value="12"/.test(quote.html) && /name="optCostCurrency"[^>]*value="INR"/.test(quote.html),
      `${quote.path} ${JSON.stringify(q)} ${quote.text.slice(0, 200)}`,
    );
    const page = await admin.get(iPage);
    check("until it has prices the quote offers 'Set the prices' and can't be marked as sent", page.html.includes(`href="${iPage}/versions/${q._id}/prices"`) && page.text.includes("Set the prices") && page.text.includes("A quote needs its prices before it can be marked as sent.") && !page.html.includes("The day you sent it"), page.text.slice(0, 200));
  },

  async u() {
    const { admin, today, iPage, inq, versions } = await rounds();
    const q = (await versions()).at(-1);
    const pricesPage = `${iPage}/versions/${q._id}/prices`;
    const two = { currency: "AUD", markupPct: "12", optName: ["Option 1", "Option 2"], optPeople: ["4", "4"], optPerPerson: ["3,043", "3,685"], optCost: ["634,000", "767,856"], optCostCurrency: ["INR", "INR"] };
    const noRate = await admin.submit(pricesPage, 'name="optName"', { ...two, optRate: ["58.2", ""] });
    check("prices with a supplier amount but no exchange rate are refused (nothing saved)", !(await versions()).at(-1).options, noRate.text.slice(0, 200));
    const priced = await admin.submit(pricesPage, 'name="optName"', { ...two, optRate: ["58.2", "58.2"] });
    const v = (await versions()).at(-1);
    check(
      "prices are saved on the quote: its currency, its markup and both options, and it is still not sent",
      v.status === "draft" && v.currency === "AUD" && v.markupPct === 12 && v.options?.length === 2 && v.options[1].name === "Option 2" && v.options[1].perPerson === 3685 && v.options[1].people === 4 && v.options[1].cost === 767856 && v.options[1].costCurrency === "INR" && v.options[1].rate === 58.2 && priced.path.startsWith(`${iPage}?note=`) && priced.text.includes(`The prices on Quote v${v.no} are saved.`),
      `${priced.path} ${JSON.stringify(v.options)} ${priced.text.slice(0, 160)}`,
    );
    check(
      "the inquiry shows what the customer is offered, and for staff the supplier's amount and the margin",
      priced.text.includes("Option 2: AUD 3,685 per person, AUD 14,740 for 4 people") && priced.text.includes("Supplier INR 767,856 at 1 AUD = 58.2 INR is AUD 13,193. Margin AUD 1,547 (11.7%).") && priced.text.includes("Priced with a 12% markup.") && priced.text.includes("Change the prices"),
      priced.text.slice(priced.text.indexOf("Option 1:"), priced.text.indexOf("Option 1:") + 400),
    );
    const sent = await admin.submit(iPage, "The day you sent it", { sentOn: today });
    check("with prices set the quote can be marked as sent, and the inquiry moves to Quote sent", (await versions()).at(-1).status === "sent" && (await inq()).stage === "quote_sent" && sent.text.includes(`Quote v${v.no} is marked as sent.`), sent.text.slice(0, 200));
    const fixed = await admin.get(pricesPage);
    check("a sent quote's prices can't be opened for changing", fixed.path.startsWith(iPage) && !fixed.path.includes("/prices") && fixed.text.includes("This quote's prices are fixed. Add a new version to change them."), `${fixed.path} ${fixed.text.slice(0, 200)}`);
  },

  async v() {
    const { admin, today, plus, iPage, inq, versions, history } = await rounds();
    const q = (await versions()).at(-1);
    const which = await admin.submit(iPage, 'name="answer"', { answer: "accepted", on: today });
    check("accepting a quote with two options needs to say which one", which.text.includes("Say which option they chose.") && (await versions()).at(-1).status === "sent", which.text.slice(0, 200));
    const accepted = await admin.submit(iPage, 'name="answer"', { answer: "accepted", on: today, optionId: q.options[1].id });
    const i = await inq();
    const done = (await versions()).at(-1);
    const lines = await history();
    check(
      "the customer accepting an option marks it as chosen and the inquiry as Quote accepted: still an inquiry, with no trip yet",
      accepted.text.includes(`the customer accepted Quote v${q.no}.`) && i.stage === "quote_accepted" && i.openVersions === 0 && done.status === "accepted" && done.acceptedOptionId === q.options[1].id && accepted.text.includes("Chosen") && accepted.text.includes("Quote accepted") && !i.tripId && (await col("trips").countDocuments({ customerId: i.customerId })) === 0,
      accepted.text.slice(0, 200),
    );
    check("the history names the option and its price", lines.some((l) => l === `The customer accepted Quote v${q.no}, Option 2 (AUD 3,685 per person, AUD 14,740 for 4 people).`) && lines.some((l) => l.startsWith(`Prices set on Quote v${q.no}: Option 1 AUD 3,043 per person; Option 2 AUD 3,685 per person.`)), lines.slice(-6).join(" | "));
    check(
      "the history tells the whole story in order, with each stage change after the step that caused it",
      ["Asked Test Rounds Supplier (test) for an itinerary.", "Stage: New → With supplier.", "Test Rounds Supplier (test) answered", "Itinerary v1 added", "Itinerary v1 sent to the customer.", "Stage: With supplier → With customer.", "The customer asked for changes to Itinerary v1: Swap the Munnar hotel.", "The customer accepted Itinerary v3.", "Stage: With customer → Itinerary agreed.", "Asked Test Rounds Supplier (test) for a price.", "Stage: Itinerary agreed → Quote requested.", "Stage: Quote requested → Quote sent.", "Stage: Quote sent → Quote accepted."]
        .reduce((at, want) => (at < 0 ? at : lines.findIndex((l, n) => n >= at && l.startsWith(want)) < 0 ? -1 : lines.findIndex((l, n) => n >= at && l.startsWith(want)) + 1), 0) > 0,
      lines.join(" | ").slice(0, 900),
    );
    // ---- won: the inquiry becomes a trip
    const supplier = await col("suppliers").findOne({ name: "Test Rounds Supplier (test)" });
    check("with the quote accepted, the inquiry offers Won: start the trip, with the supplier already chosen", accepted.text.includes("Won: start the trip") && accepted.text.includes("The customer has accepted the quote.") && new RegExp(`<option[^>]*value="${supplier._id}"[^>]*selected`).test(accepted.html), accepted.text.slice(0, 200));
    const noDates = await admin.submit(iPage, 'name="dateFrom"', { dateFrom: "", dateTo: "" }, "Won: start the trip");
    check("starting the trip needs its dates, and nothing is made without them", noDates.text.includes("Give the day they leave.") && (await inq()).stage === "quote_accepted" && (await col("trips").countDocuments({ customerId: i.customerId })) === 0, noDates.text.slice(0, 200));

    // ---- Won is all or nothing: when the trip can't be saved, the inquiry is not left closed
    const year = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(new Date()));
    const seq = async () => (await col("counters").findOne({ _id: `trip-${year}` }))?.seq ?? 0;
    const seq0 = await seq();
    const nextNo = `JU-${year}-${String(seq0 + 1).padStart(3, "0")}`;
    await col("inquiries").updateOne({ _id: i._id }, { $set: { followUpOn: plus(3), followUpNote: "Ring about the deposit (test)" } });
    // A record already holding the next trip number makes saving the trip fail part-way.
    const blocker = randomBytes(12).toString("hex");
    await col("trips").insertOne({ _id: blocker, tripNo: nextNo, customerId: "flow-test-blocker", destinations: "Blocker (test)", dateFrom: plus(1), dateTo: plus(2), tripType: "holiday", travellerIds: [], source: "other", createdAt: new Date(), createdBy: "flow-test", updatedAt: new Date() });
    let failed;
    try {
      failed = await admin.submit(iPage, 'name="dateFrom"', { dateFrom: plus(40), dateTo: plus(52) }, "Won: start the trip");
    } finally {
      await col("trips").deleteOne({ _id: blocker });
    }
    const still = await inq();
    check(
      "Won is all or nothing: when the trip can't be saved, the inquiry stays open with its follow-up, no trip number is used up and nothing is written in the history",
      failed.status >= 500 && still.stage === "quote_accepted" && !still.tripId && !still.tripNo && still.followUpOn === plus(3) && (await seq()) === seq0 && (await col("trips").countDocuments({ customerId: i.customerId })) === 0 && !(await history()).some((l) => l.startsWith("Won:")),
      `${failed.status} ${still.stage} ${still.tripId} seq ${await seq()} (was ${seq0})`,
    );

    // ---- a trip started by mistake can be undone while it has no money and no documents
    const first = await admin.submit(iPage, 'name="dateFrom"', { dateFrom: plus(40), dateTo: plus(52) }, "Won: start the trip");
    const mistake = await col("trips").findOne({ customerId: i.customerId });
    const mPage = `/trips/${mistake._id}`;
    check("the trip takes the next number, and its page offers to undo it while it has no money and no documents", mistake.tripNo === nextNo && (await seq()) === seq0 + 1 && (await inq()).wonFrom?.stage === "quote_accepted" && first.text.includes("Started by mistake?") && first.text.includes("Undo: back to an inquiry"), `${mistake.tripNo} ${first.text.slice(0, 200)}`);
    await admin.submit(mPage, 'name="text"', { text: "Deposit asked for (test)." }, "Add note");
    await admin.submit(mPage, 'name="dueOn"', { text: "Check the deposit came in (test)", dueOn: plus(2) }, "Add task");
    await col("trips").updateOne({ _id: mistake._id }, { $set: { documents: [{ id: "x", kind: "other", file: { key: "none", name: "x.pdf", size: 1, type: "application/pdf" }, at: new Date(), by: "flow-test", byName: "Flow test" }] } });
    const withDoc = await admin.get(mPage);
    const refused = await admin.post(first, "Undo: back to an inquiry", {}, "Undo: back to an inquiry");
    check("once the trip has a document (or money) the undo is not offered, and a page left open is refused", !withDoc.text.includes("Started by mistake?") && refused.text.includes("This trip has money or documents on it, so it can't be undone.") && (await inq()).stage === "won" && !!(await col("trips").findOne({ _id: mistake._id })), refused.text.slice(0, 200));
    await col("trips").updateOne({ _id: mistake._id }, { $unset: { documents: "" } });
    const undone = await admin.submit(mPage, "Undo: back to an inquiry", {}, "Undo: back to an inquiry");
    const reopened = await inq();
    const movedNote = await col("activity").findOne({ customerId: i.customerId, kind: "note", text: "Deposit asked for (test)." });
    const movedTask = await col("tasks").findOne({ text: "Check the deposit came in (test)" });
    check(
      "undoing removes the trip, gives back its number, and opens the inquiry again as it was, with its follow-up",
      undone.path.startsWith(iPage) && undone.text.includes(`Trip ${nextNo} is undone. ${reopened.inquiryNo} is open again (Quote accepted)`) && !(await col("trips").findOne({ _id: mistake._id })) && (await seq()) === seq0 && reopened.stage === "quote_accepted" && !reopened.tripId && !reopened.tripNo && !reopened.wonFrom && reopened.followUpOn === plus(3) && reopened.followUpNote === "Ring about the deposit (test)" && undone.text.includes("Won: start the trip"),
      `${undone.path} ${undone.text.slice(0, 200)} | ${reopened.stage} seq ${await seq()}`,
    );
    check(
      "the trip's notes, history and tasks move back to the inquiry, and its history says what happened",
      movedNote?.inquiryId === i._id && !movedNote.tripId && movedTask?.inquiryId === i._id && !movedTask.tripId && (await col("activity").countDocuments({ tripId: mistake._id })) === 0 && (await history()).at(-1) === `Trip ${nextNo} was started by mistake and has been undone. Stage: Won → Quote accepted.` && (await history()).some((l) => l.startsWith(`Trip started from ${reopened.inquiryNo}`)) && undone.text.includes("Deposit asked for (test).") && undone.text.includes("Check the deposit came in (test)"),
      (await history()).slice(-5).join(" | "),
    );
    await col("tasks").updateOne({ _id: movedTask._id }, { $set: { status: "done", doneAt: new Date(), doneBy: "flow-test", doneByName: "Flow test" } });

    const won = await admin.submit(iPage, 'name="dateFrom"', { dateFrom: plus(40), dateTo: plus(52), supplierRef: " RS  901 " }, "Won: start the trip");
    const after = await inq();
    const trip = await col("trips").findOne({ customerId: i.customerId });
    check("the next trip started takes the number that was given back", trip?.tripNo === nextNo && (await seq()) === seq0 + 1, `${trip?.tripNo} seq ${await seq()}`);
    const tripHist = trip ? (await col("activity").find({ tripId: trip._id }).sort({ at: 1 }).toArray()).map((a) => a.text) : [];
    check(
      "Won closes the inquiry and starts a trip from it: same customer, places, travellers and person looking after it, with the supplier and the accepted quote",
      !!trip && won.path.startsWith(`/trips/${trip._id}`) && won.text.includes(`Won. Trip ${trip.tripNo} has started`) && /^JU-\d{4}-\d{3,}$/.test(trip.tripNo) && trip.inquiryId === after._id && trip.inquiryNo === after.inquiryNo && trip.versionId === done._id && trip.destinations === after.destinations && trip.dateFrom === plus(40) && trip.dateTo === plus(52) &&
        trip.supplierId === supplier._id && trip.supplierName === supplier.name && trip.supplierRef === "RS 901" && trip.ownerId === after.ownerId && trip.adults === after.adults && !trip.money && !trip.cancelled &&
        after.stage === "won" && after.tripId === trip._id && after.tripNo === trip.tripNo && !after.followUpOn,
      `${won.path} ${JSON.stringify(trip ?? {}).slice(0, 400)} | ${after.stage}`,
    );
    check(
      "both histories say what happened",
      (await history()).at(-1) === `Won: Quote accepted → Won. Trip ${trip.tripNo} started.` && tripHist[0].startsWith(`Trip started from ${after.inquiryNo} (Quote v${q.no} accepted): `) && tripHist[0].includes("Supplier: Test Rounds Supplier (test).") && tripHist[0].includes("Supplier's reference: RS 901."),
      `${(await history()).at(-1)} | ${tripHist.join(" | ")}`,
    );
    check(
      "the trip's page shows it In progress, where it came from, the quote accepted, and that no money is recorded yet",
      won.text.includes("In progress") && won.text.includes(`Inquiry ${after.inquiryNo}`) && won.text.includes(`Quote v${q.no} · Option 2: AUD 3,685 per person, AUD 14,740 for 4 people`) && won.text.includes("Leaves in 40 days") && won.text.includes("Not recorded yet.") && won.text.includes("Test Rounds Supplier (test)") && won.text.includes("supplier ref RS 901"),
      won.text.slice(0, 400),
    );
    const closed = await admin.get(iPage);
    check(
      "the won inquiry is kept as it was and points to its trip, with nothing more to add, move or edit",
      closed.text.includes(`This inquiry became trip ${trip.tripNo}`) && closed.html.includes(`href="/trips/${trip._id}"`) && closed.text.includes("Itinerary v1") && closed.text.includes("Test Rounds Supplier (test)") && !closed.text.includes("Ask a supplier") && !closed.html.includes('name="supplierId"') && !closed.html.includes('name="kind"') && !closed.html.includes('name="answer"') && !closed.html.includes('name="stage"') && !closed.html.includes('name="reason"') && !closed.html.includes(`href="/inquiries/${after._id}/edit"`) && !closed.text.includes("Trip money"),
      closed.text.slice(0, 300),
    );
    const twice = await admin.post(accepted, 'name="dateFrom"', { dateFrom: plus(40), dateTo: plus(52) }, "Won: start the trip");
    check("pressing Won again from a page left open makes no second trip", twice.text.includes("already won") && (await col("trips").countDocuments({ customerId: i.customerId })) === 1, twice.text.slice(0, 200));
    const wonTab = await admin.get("/inquiries?tab=won");
    const openList = await admin.get("/inquiries?tab=open");
    const tripsTab = await admin.get("/trips");
    check("it is under Won on Inquiries (not Open), and under In progress on Trips", wonTab.text.includes(after.destinations) && wonTab.text.includes(`Trip ${trip.tripNo}`) && !openList.text.includes(after.destinations) && tripsTab.text.includes(after.destinations) && tripsTab.text.includes(trip.tripNo) && tripsTab.text.includes("No trip money recorded"), `${wonTab.text.slice(0, 200)} || ${tripsTab.text.slice(0, 200)}`);
    const home = await admin.get("/?who=all");
    check("a won inquiry is no longer on Follow-ups", !home.html.includes(`href="/inquiries/${after._id}"`), home.text.slice(0, 200));
  },

  // ------------------------------------------------------------ the customer's private link (w, x; y is run by itself with a made-up email key)
  async w() {
    const { admin, add } = await crm();
    await add({ name: "Test Link Example", phone: "0491 570 158", email: "test-link@example.invalid", destinations: "Rajasthan (test)" });
    const { iPage, inq, versions, activity, pdf, linkOf, lastMail } = await linked();
    const filesOn = !(await admin.get(iPage)).text.includes("file storage is not connected");
    const first = await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Rajasthan, 10 nights", note: "STAFF NOTE: margin is thin.", ...(filesOn ? { file: pdf("Rajasthan itinerary.pdf") } : {}), send: "yes", via: "link" }, "Save");
    const [v1] = await versions();
    const link = linkOf(first.html);
    check(
      "a sent version has a private link on the staff page with the last day it works; the link itself is not kept in the database",
      v1?.status === "sent" && !!v1.linkSalt && !!link && link.startsWith(`/c/${v1._id}/`) && first.text.includes("The customer's private link") && /It works until \d{1,2} \w+ \d{4}, or until they answer\./.test(first.text) && !JSON.stringify(v1).includes(link.split("/")[3]),
      `${link} ${first.text.slice(0, 200)}`,
    );
    check("with no email key here, the page says the CRM can't send it and offers no email form", process.env.RESEND_API_KEY ? true : first.text.includes("Email is not set up on this site yet") && !/type="email"[^>]*name="to"/.test(first.html));

    const visitor = new Browser("visitor");
    const page = await visitor.get(link);
    check(
      "the link opens without signing in and shows the itinerary and what the customer can do, with nothing meant for staff",
      page.path === link && page.text.includes("Rajasthan, 10 nights") && page.text.includes("For Test") && page.text.includes("Your itinerary, version 1") && page.text.includes("Accept this itinerary") && page.text.includes("Or ask for changes") && !page.text.includes("STAFF NOTE") && !page.html.includes("STAFF NOTE") && !page.text.includes("Follow-ups") && !page.html.includes("/inquiries/") && (!filesOn || page.text.includes("Rajasthan-itinerary.pdf")),
      page.text.slice(0, 300),
    );
    if (filesOn) {
      const file = await fetch(`${BASE}${link}/file`);
      const bytes = Buffer.from(await file.arrayBuffer());
      const dl = await fetch(`${BASE}${link}/file?download=1`);
      await dl.arrayBuffer();
      check("the file on the link comes back exactly, to open or to download, and is never stored by the browser", file.status === 200 && bytes.equals(await store.read(v1.file.key)) && file.headers.get("content-disposition")?.startsWith("inline") && dl.headers.get("content-disposition")?.startsWith("attachment") && file.headers.get("cache-control")?.includes("no-store"), `${file.status} ${file.headers.get("content-disposition")}`);
    }
    const wrong = link.slice(0, -1) + (link.endsWith("A") ? "B" : "A");
    const bad = await visitor.get(wrong);
    const badFile = await fetch(`${BASE}${wrong}/file`);
    await badFile.arrayBuffer();
    const never = await visitor.get(`/c/${"0".repeat(24)}/${link.split("/")[3]}`);
    check("a link that is one letter out, or for something that does not exist, shows the same 'not valid' page and gives no file", bad.text.includes("This link is not valid any more") && !bad.text.includes("Rajasthan") && badFile.status === 404 && never.text.includes("This link is not valid any more"), `${bad.text.slice(0, 120)} ${badFile.status}`);

    const blank = await visitor.submit(link, 'value="changes"', { text: "   " }, "Ask for changes");
    check("asking for changes with nothing typed is refused", blank.text.includes("Please tell us what you would like changed.") && (await versions())[0].status === "sent", blank.text.slice(0, 200));
    // Too many tries: fill this link's counter, as 20 tries in 15 minutes would, then try once more.
    await col("rate_limits").updateOne({ _id: `link-answer:${v1._id}` }, { $set: { count: 20, resetAt: new Date(Date.now() + 15 * 60_000) } }, { upsert: true });
    const limited = await visitor.submit(link, 'value="changes"', { text: "One more try." }, "Ask for changes");
    check("after 20 tries in 15 minutes the link takes no more answers for a while", limited.text.includes("Too many tries. Please wait a few minutes and try again.") && (await versions())[0].status === "sent", limited.text.slice(0, 200));
    await col("rate_limits").deleteOne({ _id: `link-answer:${v1._id}` });
    const asked = await visitor.submit(link, 'value="changes"', { text: "Two more nights in Udaipur please." }, "Ask for changes");
    const v1b = (await versions())[0];
    const i = await inq();
    const last = (await activity()).at(-1);
    const mail = await lastMail("customer_answer");
    check(
      "the customer's own request for changes is recorded as theirs, the move comes back to us, and staff are emailed",
      v1b.status === "changes" && v1b.answeredBy === "customer" && v1b.answer === "Two more nights in Udaipur please." && i.openVersions === 0 && i.stage === "with_customer" && last.text === "The customer asked for changes to Itinerary v1 on their link: Two more nights in Udaipur please." && last.byName === "Test Link Example (on their link)" &&
        TEST_EMAIL.test(mail?.to ?? "") && mail.subject === "Test Link Example asked for changes to Itinerary v1" && mail.text.includes("They want: Two more nights in Udaipur please.") && mail.text.includes(`${iPage}#versions`),
      `${JSON.stringify({ s: v1b.status, by: v1b.answeredBy })} ${last.text} | ${last.byName} | ${mail?.subject}`,
    );
    const fileAfter = await fetch(`${BASE}${link}/file`);
    await fileAfter.arrayBuffer();
    check("after they answer, the link only says what happened: no buttons and no file", asked.text.includes("Thank you: we have your changes") && asked.text.includes("You asked for: Two more nights in Udaipur please.") && !asked.html.includes('value="accepted"') && !asked.html.includes('value="changes"') && fileAfter.status === 404, `${asked.text.slice(0, 200)} ${fileAfter.status}`);
    const staff = await admin.get(iPage);
    check("the staff page shows it was the customer who answered, and that it is our move", staff.text.includes("changes asked") && staff.text.includes("by the customer on their link") && staff.text.includes("your move") && !staff.text.includes("The customer's private link"), staff.text.slice(0, 200));
  },

  async x() {
    const { admin, plus, iPage, inq, versions, activity, linkOf, lastMail } = await linked();
    await admin.submit(iPage, 'name="kind"', { kind: "quote", title: "Rajasthan, 12 nights", note: "Two hotel grades." }, "Save");
    const q = (await versions()).at(-1);
    const sent = await admin.submit(`${iPage}/versions/${q._id}/prices`, 'name="optName"', { currency: "AUD", markupPct: "12", optName: ["Option 1", "Option 2"], optPeople: ["2", "2"], optPerPerson: ["2,400", "2,950"], optCost: ["250,000", "306,000"], optCostCurrency: ["INR", "INR"], optRate: ["58.2", "58.2"] }, "Save and mark as sent today");
    const link = linkOf(sent.html);
    const visitor = new Browser("visitor");
    const page = await visitor.get(link);
    check(
      "the customer's link for a quote shows each option's price per person and total, and none of the supplier's figures or staff notes",
      !!link && page.text.includes("Your quote, version 2") && page.text.includes("AUD 2,400 per person, AUD 4,800 for 2 people") && page.text.includes("AUD 2,950 per person, AUD 5,900 for 2 people") && page.text.includes("Accept the option I chose") && !/Supplier|Margin|markup|INR|Two hotel grades/i.test(page.text) && !/250,?000|306,?000|58\.2|Two hotel grades/.test(page.html),
      page.text.slice(0, 400),
    );
    const none = await visitor.submit(link, 'value="accepted"', {}, "Accept the option I chose");
    check("accepting without choosing an option is refused", none.text.includes("Please choose one of the options.") && (await versions()).at(-1).status === "sent", none.text.slice(0, 200));
    const opts = (await versions()).at(-1).options;
    const yes = await visitor.submit(link, 'value="accepted"', { optionId: opts[1].id, text: "Looks great." }, "Accept the option I chose");
    const done = (await versions()).at(-1);
    const i = await inq();
    const last = (await activity()).filter((a) => a.kind === "version").at(-1);
    const mail = await lastMail("customer_answer");
    check(
      "the customer accepting an option on their link makes the inquiry Quote accepted (no trip yet), records the option, and emails staff",
      done.status === "accepted" && done.acceptedOptionId === opts[1].id && done.answeredBy === "customer" && i.stage === "quote_accepted" && !i.tripId && last.text === "The customer accepted Quote v2, Option 2 (AUD 2,950 per person, AUD 5,900 for 2 people) on their link. Looks great." && mail.subject === "Test Link Example accepted Quote v2" && mail.text.includes("Option 2: AUD 2,950 per person, AUD 5,900 for 2 people. They added: Looks great."),
      `${done.status} ${i.stage} | ${last.text} | ${mail?.subject}`,
    );
    check("the link then thanks them and names what they chose, with nothing left to press", yes.text.includes("Thank you: you accepted this quote") && yes.text.includes("You chose Option 2: AUD 2,950 per person, AUD 5,900 for 2 people.") && !yes.html.includes('value="accepted"'), yes.text.slice(0, 300));
    // A second tab left open before they answered still has the form: posting it must change nothing.
    const again = await visitor.post(page, 'value="changes"', { text: "Changed my mind." }, "Ask for changes");
    const still = (await versions()).at(-1);
    check("a second answer from a tab left open is refused and changes nothing", again.text.includes("This has already been answered.") && still.status === "accepted" && still.answer === "Looks great." && (await activity()).filter((a) => a.kind === "version").at(-1).text === last.text, `${again.text.slice(0, 200)} ${still.status}`);
    await col("versions").updateOne({ _id: q._id }, { $set: { sentOn: plus(-31) } });
    const late = await visitor.get(link);
    check("31 days after it was sent, the link stops working", late.text.includes("This link is not valid any more") && !late.text.includes("Rajasthan"), late.text.slice(0, 160));
  },

  // Run by itself with a made-up email key, for the app and for this run alike:
  //   RESEND_API_KEY=re_made_up ... next start, and RESEND_API_KEY=re_made_up node scripts/flow-test.mjs y
  async y() {
    if (!process.env.RESEND_API_KEY) throw new Error("Phase y needs a made-up RESEND_API_KEY, to see what happens when the email service refuses.");
    // With a made-up key a sign-in code email is refused and its record hides the code, so this
    // phase uses the admin sign-in left by phase a (run it after a).
    if ((await new Browser("admin").get("/")).path !== "/") throw new Error("Phase y needs the admin signed in: run phase a first, without the made-up key.");
    const { admin, add } = await crm();
    await add({ name: "Test Email Example", phone: "0491 570 159", email: "test-email@example.invalid", destinations: "Bhutan (test)" });
    const customer = await col("customers").findOne({ phoneKey: "61491570159" });
    const first = await col("inquiries").findOne({ customerId: customer._id });
    const iPage = `/inquiries/${first._id}`;
    const draft = await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Bhutan, 7 nights", note: "First draft." }, "Save");
    check("with email set up, a version not yet sent offers to email it, with the customer's address filled in", /name="to"[^>]*value="test-email@example.invalid"/.test(draft.html) && draft.text.includes("Email it and mark as sent today"), draft.text.slice(0, 200));
    const typo = await admin.submit(iPage, 'autoComplete="off" name="to"', { to: "not-an-address", message: "" }, "Email it and mark as sent today");
    check("an address that is not an email address is refused", typo.text.includes("That is not an email address.") && (await col("versions").findOne({ inquiryId: first._id })).status === "draft", typo.text.slice(0, 200));
    const refused = await admin.submit(iPage, 'autoComplete="off" name="to"', { to: "test-email@example.invalid", message: "Here it is." }, "Email it and mark as sent today");
    const v = await col("versions").findOne({ inquiryId: first._id });
    const mail = await col("outbox").find({ kind: "customer_link" }).sort({ createdAt: -1 }).limit(1).next();
    check(
      "when the email service refuses, the CRM says so and marks nothing as sent; the record keeps who and why, never the message or the link",
      refused.text.includes("The email did not go out, so nothing was marked as sent.") && v.status === "draft" && !v.sentOn && mail?.status === "failed" && mail.to === "test-email@example.invalid" && mail.subject === "Your itinerary from Journeys Unlimited: Bhutan, 7 nights" && !!mail.error && !mail.text && !mail.html && !JSON.stringify(mail).includes("/c/"),
      `${refused.text.slice(0, 200)} ${v.status} ${mail?.status} ${mail?.subject}`,
    );
    const viaForm = await admin.submit(iPage, 'name="kind"', { kind: "itinerary", title: "Bhutan, 8 nights", note: "One more night in Paro.", send: "yes", via: "email", message: "Here is the longer one." }, "Save");
    const v2 = (await col("versions").find({ inquiryId: first._id }).sort({ no: 1 }).toArray())[1];
    check(
      "sending by email from the add form: the version is saved first, and when the email does not go out the page says it is saved but not sent, and nothing is marked as sent",
      v2?.status === "draft" && !v2.sentOn && viaForm.text.includes("Itinerary v2 is saved, but it has not been sent. The email did not go out") && !viaForm.path.includes("sent="),
      `${viaForm.path} ${viaForm.text.slice(0, 240)} ${v2?.status}`,
    );
  },

  // ------------------------------------------------------------ the team: who looks after what, handing over, tasks and notes for each other
  async team1() {
    const { admin, add, staff, me, other } = await teamwork();
    const made = await add({ name: "Test Team Example", email: "test-team@example.invalid", destinations: "Uttarakhand (test)" });
    const { first, iPage, inq, activity } = await teamwork();
    check("whoever adds an inquiry looks after it, and its page says so", first?.ownerId === me._id && made.text.includes("looked after by you") && made.text.includes("Looked after by") && made.text.includes("Test Admin (you)"), made.text.slice(0, 300));
    const staffHome = await staff.get("/");
    const staffAll = await staff.get("/?who=all");
    check("someone else's inquiry is not on your own Follow-ups, but is on Everyone's, saying who looks after it", !staffHome.text.includes("Uttarakhand (test)") && staffAll.text.includes("Uttarakhand (test)") && staffAll.text.includes("Looked after by Test Admin") && staffHome.html.includes('href="/?who=all"'), staffAll.text.slice(0, 300));
    const handed = await admin.submit(iPage, "Where things stand", { to: other._id, note: "Wants Kedarnath in May. Waiting on their dates." }, "Hand over");
    const last = (await activity()).at(-1);
    check(
      "handing over gives it to that person, with the note in the history",
      (await inq()).ownerId === other._id && handed.text.includes("Handed over to Test Staff. It is on their Follow-ups now.") && last.kind === "handover" && last.text === "Handed over from Test Admin to Test Staff. Wants Kedarnath in May. Waiting on their dates." && last.byName === "Test Admin",
      `${handed.text.slice(0, 200)} | ${last?.text}`,
    );
    const nowStaff = await staff.get("/");
    const nowAdmin = await admin.get("/");
    check("it moves to the new person's Follow-ups and off yours", nowStaff.text.includes("Uttarakhand (test)") && !nowAdmin.text.includes("Uttarakhand (test)"), nowStaff.text.slice(0, 300));
    const again = await admin.submit(iPage, "Where things stand", { to: other._id, note: "" }, "Hand over");
    check("handing it to the person who already has it is refused", again.text.includes("Test Staff is already looking after it.") && (await activity()).filter((a) => a.kind === "handover").length === 1, again.text.slice(0, 200));
    const list = await admin.get(`/inquiries?tab=all&who=${other._id}`);
    const nobody = await admin.get("/inquiries?tab=all&who=nobody");
    check("the inquiry list can show one person's inquiries, or those nobody looks after", list.text.includes("Uttarakhand (test)") && list.text.includes("Looked after by Test Staff") && !nobody.text.includes("Uttarakhand (test)"), list.text.slice(0, 300));
  },

  async team2() {
    const { admin, staff, other, plus, section, customer, iPage, tasks, activity } = await teamwork();
    // A run cut short leaves its tasks behind: start again from none.
    await col("tasks").deleteMany({ $or: [{ customerId: customer._id }, { text: "Renew the Travel Dilse rate sheet (test)" }] });
    const past = await admin.submit(iPage, "Ask Travel Dilse for the Munnar", { text: "Chase the hotel", forId: other._id, dueOn: plus(-1) }, "Add task");
    check("a task due in the past is refused", past.text.includes("The due day is in the past.") && (await tasks()).length === 0, past.text.slice(0, 200));
    const set = await admin.submit(iPage, "Ask Travel Dilse for the Munnar", { text: "Ask Soul 2 Soul for May prices", forId: other._id, dueOn: plus(1) }, "Add task");
    const [t1] = await tasks();
    const last = (await activity()).at(-1);
    check(
      "a task for someone is saved on the inquiry and written in its history",
      t1?.status === "open" && t1.forId === other._id && t1.dueOn === plus(1) && t1.inquiryId && set.text.includes("Task added for Test Staff.") && set.text.includes("Ask Soul 2 Soul for May prices") && last.kind === "task" && last.text.startsWith("Task for Test Staff: Ask Soul 2 Soul for May prices (by "),
      `${set.text.slice(0, 200)} | ${last?.text}`,
    );
    const theirs = await staff.get("/");
    const yours = await admin.get("/");
    check("it shows in their tasks, due tomorrow and from who, and in yours under tasks you gave others", section(theirs, "Your tasks").includes("Ask Soul 2 Soul for May prices") && section(theirs, "Your tasks").includes("from Test Admin") && section(theirs, "Your tasks").includes("Due tomorrow") && section(yours, "Tasks you gave others").includes("Ask Soul 2 Soul for May prices") && !section(yours, "Your tasks").includes("Ask Soul 2 Soul"), section(theirs, "Your tasks").slice(0, 300));
    const done = await staff.submit("/", `value="${t1._id}"`, {}, "Done");
    const t1b = (await tasks())[0];
    check("ticking it done from Follow-ups closes it, says who, and writes it in the history", t1b.status === "done" && t1b.doneBy === other._id && done.text.includes("Done: Ask Soul 2 Soul for May prices") && !section(done, "Your tasks").includes("Ask Soul 2 Soul") && (await activity()).at(-1).text === "Task done: Ask Soul 2 Soul for May prices", done.text.slice(0, 200));
    const own = await admin.submit("/", "Call Travel Dilse about next", { text: "Renew the Travel Dilse rate sheet (test)", forId: (await person(ADMIN))._id }, "Add task");
    const lone = await col("tasks").findOne({ text: "Renew the Travel Dilse rate sheet (test)" });
    check("a task on its own, from Follow-ups, belongs to no customer and shows in your tasks", !!lone && !lone.inquiryId && !lone.customerId && section(own, "Your tasks").includes("Renew the Travel Dilse rate sheet (test)") && own.text.includes("Task added for you."), own.text.slice(0, 200));
    if (lone) await admin.submit("/", `value="${lone._id}"`, {}, "Done");
  },

  async team3() {
    const { admin, staff, me, other, section, iPage, tPage, inq, tasks, activity } = await teamwork();
    // Phase team1 left it with the other person; a run cut short may not have. Start from there.
    await col("inquiries").updateOne({ _id: (await inq())._id }, { $set: { ownerId: other._id } });
    const wrote = await admin.submit(iPage, 'aria-label="Note"', { text: "They called while you were out: prefer trains to flights.", forId: other._id }, "Add note");
    const note = (await activity()).filter((a) => a.kind === "note").at(-1);
    check("a note can be addressed to someone, and the history says it is not seen yet", note?.forId === other._id && !note.seenAt && wrote.text.includes("Note added for Test Staff.") && wrote.text.includes("For Test Staff, not seen yet"), wrote.text.slice(0, 200));
    check("writing a note is the first thing done on a New inquiry, so it becomes Open (In discussion), with the stage line after the note", (await inq()).stage === "in_discussion" && (await activity()).at(-1).text === "Stage: New → In discussion.", `${(await inq()).stage} | ${(await activity()).at(-1).text}`);
    const theirs = await staff.get("/");
    check("it shows on their Follow-ups under Notes for you, from who, and not on yours", section(theirs, "Notes for you").includes("prefer trains to flights") && section(theirs, "Notes for you").includes("From Test Admin") && !(await admin.get("/")).text.includes("prefer trains to flights"), section(theirs, "Notes for you").slice(0, 300));
    const seen = await staff.submit("/", `value="${note._id}"`, {}, "Seen");
    const after = (await activity()).find((a) => a._id === note._id);
    check("pressing Seen marks it and takes it off their list; the inquiry shows when it was seen", !!after.seenAt && seen.text.includes("Marked as seen.") && !seen.text.includes("Notes for you") && (await admin.get(iPage)).text.includes("For Test Staff, seen"), seen.text.slice(0, 200));
    const back = await admin.submit(tPage, "Where things stand", { to: me._id, note: "Back with me over Christmas." }, "Hand over");
    const last = (await activity()).filter((a) => a.kind === "handover").at(-1);
    check("handing over a customer moves their open inquiries, with the note in each history", (await inq()).ownerId === me._id && back.text.includes("Their open inquiry is yours now.") && last.text === "Test Admin took this over from Test Staff. Back with me over Christmas.", `${back.text.slice(0, 200)} | ${last?.text}`);
    const ct = await admin.submit(tPage, "Call to ask about their parents", { text: "Send them the Char Dham package", forId: other._id }, "Add task");
    const t = (await tasks()).at(-1);
    check("a task can be set on the customer, not on one inquiry, and shows on their page", t.customerId === (await inq()).customerId && !t.inquiryId && t.status === "open" && ct.text.includes("Send them the Char Dham package") && ct.text.includes("Task added for Test Staff."), ct.text.slice(0, 200));
    const page = await staff.get(tPage);
    check("the customer page says who looks after them", page.text.includes("Looked after by Test Admin."), page.text.slice(0, 300));
  },

  // ------------------------------------------------------------ a supplier's file and the customer's file, added in one go
  async both() {
    const { admin, today, plus, add } = await crm();
    const supplier = await col("suppliers").findOne({ name: "Test Rounds Supplier (test)" });
    if (!supplier) throw new Error("phase both needs the rounds test supplier: run phase p before it");
    const pdf = (name) => new File([`%PDF-1.4\n% flow test ${randomBytes(4).toString("hex")}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`], name, { type: "application/pdf" });
    await add({ firstName: "Test", lastName: "Both Example", email: "test-both@example.invalid", destinations: "Agra and Mathura (test)" });
    const c = await col("customers").findOne({ email: "test-both@example.invalid" });
    const first = c ? await col("inquiries").findOne({ customerId: c._id }) : null;
    if (!first) throw new Error("the inquiry for this phase was not made");
    const iPage = `/inquiries/${first._id}`;
    const inq = () => col("inquiries").findOne({ _id: first._id });
    const requests = () => col("supplier_requests").find({ inquiryId: first._id }).sort({ createdAt: 1 }).toArray();
    const versions = () => col("versions").find({ inquiryId: first._id }).sort({ no: 1 }).toArray();
    const history = async () => (await col("activity").find({ inquiryId: first._id }).sort({ at: 1 }).toArray()).map((a) => a.text);
    const saved = async () => `${(await requests()).length} requests, ${(await versions()).length} versions`;
    // The form is found by its "What it is" list. What a refused form says, and that it keeps what was typed, is checked in a real browser (npm run browser-check).
    const FORM = 'name="kind"';
    // Whether an option is the one chosen in the add form (other forms on the page list suppliers too).
    const chosen = (html, value) => new RegExp(`<option[^>]*value="${value}"[^>]*selected`).test([...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[0]).find((f) => f.includes(FORM)) ?? "");
    const emailOff = (await (await fetch(`${BASE}/api/health`)).json()).email === "off";
    const page = await admin.get(iPage);
    check(
      "one form adds an itinerary or quote: a supplier's or ours, with nothing asked of a supplier it starts on our itinerary",
      page.text.includes("Add an itinerary or quote") && ["supplier_itinerary", "supplier_quote", "itinerary", "quote"].every((k) => page.html.includes(`value="${k}"`)) && page.text.includes("Supplier itinerary") && page.text.includes("Our quote (with prices)") && chosen(page.html, "itinerary") && page.text.includes("Our own work: not from a supplier") && page.text.includes("Send this to the customer now") &&
        !page.html.includes('name="supplierFile"') && !page.text.includes("Save and mark as sent today"),
      page.text.slice(0, 300),
    );

    // ---- a supplier's file
    const theirs = { kind: "supplier_itinerary", supplierId: supplier._id, title: "Agra 4 nights, their plan", ref: "  RS   4471 ", note: "Two hotel options." };
    await admin.submit(iPage, FORM, { ...theirs, backOn: today, file: new File(["plain text"], "notes.txt", { type: "text/plain" }) }, "Save");
    await admin.submit(iPage, FORM, { ...theirs, backOn: plus(1), file: pdf("Supplier itinerary.pdf") }, "Save");
    await admin.submit(iPage, FORM, { ...theirs, supplierId: "", backOn: today, file: pdf("Supplier itinerary.pdf") }, "Save");
    await admin.submit(iPage, FORM, { kind: "supplier_itinerary", supplierId: supplier._id, backOn: today, title: "Nothing in it" }, "Save");
    check("a supplier's file is refused, with nothing saved, when the file is not a kind we keep, the day is in the future, no supplier is chosen, or there is neither a file nor a note", (await saved()) === "0 requests, 0 versions" && (await inq()).stage === "new", await saved());
    const got = await admin.submit(iPage, FORM, { ...theirs, backOn: plus(-1), file: pdf("Supplier itinerary.pdf") }, "Save");
    const [r] = await requests();
    check(
      "a supplier's itinerary is kept under Suppliers with who sent it, the day, its title, their reference and a note, as sent without being asked for here; no version is made",
      (await saved()) === "1 requests, 0 versions" && r.status === "answered" && r.unasked === true && r.supplierId === supplier._id && r.purpose === "itinerary" && r.sentOn === plus(-1) && r.backOn === plus(-1) && r.title === "Agra 4 nights, their plan" && r.ref === "RS 4471" && r.answerNote === "Two hotel options." &&
        r.file?.name === "Supplier-itinerary.pdf" && r.file.key.startsWith(`inquiries/${first._id}/requests/${r._id}/`) && (await store.has(r.file.key)) && (await inq()).openRequests === 0,
      JSON.stringify(r ?? {}).slice(0, 400),
    );
    check(
      "the page and the history say what happened, and keeping a supplier's file makes a New inquiry Open",
      got.text.includes("Test Rounds Supplier (test)'s itinerary RS 4471 is saved under Suppliers.") && got.text.includes("sent an itinerary") && got.text.includes("not asked for here") && got.text.includes("Agra 4 nights, their plan · Their reference: RS 4471") && got.text.includes("What is in it: Two hotel options.") && got.text.includes("Received") && (await inq()).stage === "in_discussion" &&
        (await history()).includes("Test Rounds Supplier (test) sent an itinerary: Agra 4 nights, their plan (Supplier-itinerary.pdf), their reference RS 4471. Two hotel options.") && (await history()).at(-1) === "Stage: New → In discussion.",
      `${got.text.slice(0, 200)} | ${(await history()).join(" | ")}`,
    );
    check("straight after, the form is open on our itinerary with Made from already set to that file, named by its reference", got.path.includes(`made=${r._id}`) && chosen(got.html, "itinerary") && chosen(got.html, r._id) && got.text.includes("Test Rounds Supplier (test)'s itinerary RS 4471: Agra 4 nights, their plan, received"), got.path);
    const theirFile = await fetch(`${BASE}${iPage}/requests/${r._id}/file`, { headers: { cookie: admin.header() } });
    const theirText = Buffer.from(await theirFile.arrayBuffer()).toString("latin1");
    check("the supplier's file opens from the Suppliers box for someone signed in", theirFile.status === 200 && theirText.startsWith("%PDF"), theirFile.status);

    // ---- ours, made from it, sent in the same save
    const ours = { kind: "itinerary", fromRequestId: r._id, title: "Agra and Mathura, 4 nights", note: "Our version of their plan." };
    await admin.submit(iPage, FORM, { ...ours, send: "yes" }, "Save");
    await admin.submit(iPage, FORM, { ...ours, send: "yes", via: "whatsapp" }, "Save");
    // Where email is set up (not on a test computer) this one would go out, so it is only tried where it can't.
    if (emailOff) await admin.submit(iPage, FORM, { ...ours, send: "yes", via: "email" }, "Save");
    await admin.submit(iPage, FORM, { kind: "itinerary", title: "Agra and Mathura, 4 nights" }, "Save");
    check(
      "ours is refused, with nothing saved, when send is ticked with no way chosen, when WhatsApp is chosen for a customer with no mobile number, when email is chosen and can't be sent, or when there is neither a file nor a note",
      (await saved()) === "1 requests, 0 versions",
      await saved(),
    );
    const sent = await admin.submit(iPage, FORM, { ...ours, file: pdf("JU Agra Mathura.pdf"), send: "yes", via: "link" }, "Save");
    const [v1] = await versions();
    check(
      "our itinerary is saved as a version made from the supplier's file and, with send ticked, marked as sent today with its link picked out to copy",
      sent.text.includes("Itinerary v1 is saved and marked as sent today. Copy its link below and send it to the customer.") && sent.path.includes(`sent=${v1?._id}`) && sent.html.includes('id="send"') && v1.fromRequestId === r._id && v1.status === "sent" && v1.sentOn === today && v1.file?.name === "JU-Agra-Mathura.pdf" && (await store.has(v1.file.key)) &&
        (await inq()).stage === "with_customer" && (await inq()).openVersions === 1 && sent.text.includes("Made from Test Rounds Supplier (test)'s itinerary RS 4471 of") && (await history()).includes("Itinerary v1 sent to the customer.") && sent.text.includes("mobile number with its country code") && !sent.html.includes("https://wa.me/"),
      `${sent.path} ${sent.text.slice(0, 200)}`,
    );

    // ---- on WhatsApp: the customer needs a mobile number with its country code
    await col("customers").updateOne({ _id: c._id }, { $set: { phone: "+61 491 570 737", phoneKey: "61491570737" } });
    const wa = await admin.submit(iPage, FORM, { kind: "itinerary", title: "Agra and Mathura, 5 nights", note: "One more night.", send: "yes", via: "whatsapp" }, "Save");
    const v2 = (await versions())[1];
    const href = /href="(https:\/\/wa\.me\/61491570737\?text=[^"]+)"/.exec(wa.html)?.[1] ?? "";
    const message = decodeURIComponent(unesc(href).split("?text=")[1] ?? "");
    check(
      "sent on WhatsApp: it is marked as sent, and Send on WhatsApp opens the customer's number with a message that greets them and carries their private link",
      wa.text.includes('Itinerary v2 is saved and marked as sent today. Press "Send on WhatsApp" under it: the message is ready.') && v2?.status === "sent" && wa.text.includes("Send on WhatsApp") && message.startsWith("Hi Test, your itinerary from Journeys Unlimited for Agra and Mathura, 5 nights is ready to look at:") && message.includes(`/c/${v2._id}/`) &&
        (await history()).some((h) => h.startsWith("Itinerary v2 sent to the customer on WhatsApp. It replaces Itinerary v1")),
      `${wa.text.slice(0, 200)} | ${message.slice(0, 200)}`,
    );

    // ---- a supplier asked through JU Customers first: the form starts on their file, and saving it answers that request
    await admin.submit(iPage, 'name="purpose"', { supplierId: supplier._id, purpose: "price", asked: "Price for 4 people, please.", sentOn: plus(-2) });
    const waiting = await admin.get(iPage);
    check("while a supplier is being waited for, the form starts on their file (a quote, as a price was asked for) with that supplier chosen", chosen(waiting.html, "supplier_quote") && chosen(waiting.html, supplier._id) && !waiting.html.includes('name="fromRequestId"'), waiting.text.slice(0, 200));
    await admin.submit(iPage, FORM, { kind: "supplier_quote", supplierId: supplier._id, backOn: plus(-3), note: "x" }, "Save");
    check("their file can't have arrived before the day they were asked", (await requests())[1].status === "open" && (await requests()).length === 2);
    const priced = await admin.submit(iPage, FORM, { kind: "supplier_quote", supplierId: supplier._id, backOn: today, ref: "RS-Q-9", file: pdf("Supplier price.pdf") }, "Save");
    const rs = await requests();
    check(
      "their quote answers the request that was waiting (no second one is made), with their reference, and the form is then ready for our quote made from it",
      rs.length === 2 && rs[1].status === "answered" && !rs[1].unasked && rs[1].backOn === today && rs[1].ref === "RS-Q-9" && rs[1].file?.name === "Supplier-price.pdf" && priced.text.includes("Test Rounds Supplier (test)'s quote RS-Q-9 is saved under Suppliers.") && priced.path.includes(`made=${rs[1]._id}`) && chosen(priced.html, "quote") && chosen(priced.html, rs[1]._id) &&
        (await history()).includes("Test Rounds Supplier (test) answered with Supplier-price.pdf, their reference RS-Q-9."),
      `${priced.path} ${priced.text.slice(0, 200)} | ${JSON.stringify(rs[1] ?? {}).slice(0, 200)}`,
    );
    const quote = await admin.submit(iPage, FORM, { kind: "quote", fromRequestId: rs[1]._id, title: "Agra and Mathura, 5 nights", note: "With their price.", send: "yes", via: "link" }, "Save");
    const q = (await versions())[2];
    check("our quote is made from their quote and goes on to its prices first: it is not sent from this form, whatever is ticked", q?.kind === "quote" && q.status === "draft" && q.fromRequestId === rs[1]._id && quote.path.startsWith(`${iPage}/versions/${q._id}/prices`) && quote.text.includes("Quote v3 is saved. Now set its prices."), `${quote.path} ${quote.text.slice(0, 160)}`);
    const own = await admin.submit(iPage, FORM, { kind: "itinerary", title: "Agra and Mathura, 6 nights", note: "Our own idea." }, "Save");
    const all = await versions();
    check("a version can still be our own work and saved without sending; it makes no supplier record", own.text.includes("Itinerary v4 is saved, not sent yet.") && all[3].status === "draft" && !all[3].fromRequestId && (await requests()).length === 2, own.text.slice(0, 160));

    // ---- the answer form in the Suppliers box takes their reference too
    await admin.submit(iPage, 'name="purpose"', { supplierId: supplier._id, purpose: "itinerary", asked: "A sixth night in Mathura?", sentOn: today });
    const answered = await admin.submit(iPage, 'name="backOn"', { backOn: today, ref: " RS  4480 ", note: "Yes, same hotel." }, "Save their answer");
    const r3 = (await requests())[2];
    check("an answer recorded in the Suppliers box keeps their reference as well", r3?.status === "answered" && r3.ref === "RS 4480" && answered.text.includes("Their reference: RS 4480") && (await history()).includes("Test Rounds Supplier (test) answered, their reference RS 4480. Yes, same hotel."), `${JSON.stringify(r3 ?? {}).slice(0, 200)} | ${(await history()).at(-1)}`);
  },

  // ------------------------------------------------------------ the website form (/plan-a-trip)
  async web() {
    const { admin, today, section } = await crm();
    const me = await person(ADMIN);
    const wait = () => new Promise((r) => setTimeout(r, 3300));
    const set = await admin.submit("/admin/settings", 'name="websiteOwnerId"', { websiteOwnerId: me._id, alertEmails: ALERT_TO, markupPct: "12" }, "Save settings");
    check("Settings can choose who looks after website inquiries", (await col("settings").findOne({ _id: "settings" }))?.websiteOwnerId === me._id && set.text.includes("who looks after website inquiries"), set.text.slice(0, 200));

    const visitor = new Browser("visitor");
    const form = await visitor.get("/plan-a-trip");
    check("the form opens with no sign-in", form.path === "/plan-a-trip" && form.text.includes("Plan a trip") && form.html.includes('name="stamp"') && form.html.includes('name="website"'), form.text.slice(0, 200));
    const fields = { name: "Test Web Example", phone: "", email: "Test-Web@Example.invalid", kind: "custom", tripType: "pilgrimage", destinations: "Char Dham (test)", datesNote: "May, about 12 days", adults: "3", children: "1", departureCity: "Sydney", flights: "yes", budgetAmount: "12000", budgetPer: "total", message: "Parents are in their 70s." };
    const find = async () => {
      const c = await col("customers").findOne({ email: "test-web@example.invalid" });
      return { c, list: c ? await col("inquiries").find({ customerId: c._id }).sort({ createdAt: 1 }).toArray() : [] };
    };
    await visitor.post(form, 'name="stamp"', fields, "Send");
    check("a form sent the moment it was shown, as robots do, keeps nothing", (await find()).list.length === 0);
    await wait();
    const sent = await visitor.post(form, 'name="stamp"', fields, "Send");
    const { c, list } = await find();
    const i = list[0];
    const created = i ? await col("activity").findOne({ inquiryId: i._id, kind: "created" }) : null;
    check(
      "a real one makes the customer and the inquiry, from the website, looked after by the person in Settings, due today",
      sent.path.startsWith("/plan-a-trip/thanks") && sent.text.includes("Thank you") && sent.text.includes(`Your reference is ${i?.inquiryNo}`) && c?.name === "Test Web Example" && i?.source === "website" && i.tripType === "pilgrimage" && i.kind === "custom" && i.adults === 3 && i.children === 1 && i.flights === "yes" && i.ownerId === me._id && i.followUpOn === today && i.stage === "new" && i.message === "Parents are in their 70s." && i.notes === "From the website form. New customer." && created?.byName === "Website form",
      `${sent.path} ${JSON.stringify(i ?? {}).slice(0, 300)}`,
    );
    const home = await admin.get("/");
    check("it is on their Follow-ups, due today", section(home, "Due today").includes("Char Dham (test)"), section(home, "Due today").slice(0, 200));

    // The same email again, with another name and a phone: linked to them, their details left as they are.
    await wait();
    const again = await visitor.get("/plan-a-trip");
    await wait();
    await visitor.post(again, 'name="stamp"', { ...fields, name: "Someone Else", phone: "0491 570 313", destinations: "Bali (test)" }, "Send");
    const after = await find();
    const second = after.list[1];
    check(
      "the same email again is added to that customer without changing their details, and staff are told what differed",
      after.list.length === 2 && after.c.name === "Test Web Example" && !after.c.phone && second?.notes?.startsWith("From the website form. Linked to this customer by their email. On the form they gave: name \"Someone Else\", phone +61 491 570 313. Their details on file were not changed."),
      second?.notes,
    );

    // The hidden box robots fill: thanked, nothing kept.
    await wait();
    const trap = await visitor.get("/plan-a-trip");
    await wait();
    const trapped = await visitor.post(trap, 'name="stamp"', { ...fields, website: "http://spam.example", destinations: "Spam (test)" }, "Send");
    check("a robot that fills the hidden box is thanked and nothing is kept", trapped.path === "/plan-a-trip/thanks" && (await find()).list.length === 2, trapped.path);

    // Too many from one place in an hour: nothing more is kept.
    await col("rate_limits").updateMany({ _id: /^website-ip:/ }, { $set: { count: 5 } });
    await wait();
    const many = await visitor.get("/plan-a-trip");
    await wait();
    await visitor.post(many, 'name="stamp"', { ...fields, destinations: "Too many (test)" }, "Send");
    check("after 5 in an hour from one place, no more are kept", (await find()).list.length === 2);
    await col("rate_limits").deleteMany({ _id: /^website-(ip|all):/ });
  },

  // ------------------------------------------------------------ trips: added directly, their money, documents, status, team and Analytics
  async trips() {
    const { admin, plus, section } = await crm();
    const me = await person(ADMIN);
    const other = await person(STAFF);
    if (!other) throw new Error("phase trips needs the test staff person: run phase b before it");
    const list = await admin.get("/customers");
    check("Customers offers to add a past or booked trip, and no Add an inquiry button", list.text.includes("+ Add a past or booked trip") && list.html.includes('href="/trips/new"') && !list.html.includes(`href="/inquiries/new"`), list.text.slice(0, 200));
    const tripsPage = await admin.get("/trips");
    const tabNames = [...new Set([...tripsPage.html.matchAll(/<a[^>]*href="\/trips\?tab=([a-z_]+)"[^>]*>([^<(]+)</g)].map((m) => `${m[1]}:${m[2].trim()}`))];
    check("Trips is in the header with the tabs In progress, In transit, Travelled, Cancelled and All, and its own add button", tripsPage.html.includes('href="/trips"') && tabNames.join() === "in_progress:In progress,in_transit:In transit,travelled:Travelled,cancelled:Cancelled,all:All" && tripsPage.text.includes("+ Add a past or booked trip"), `${tabNames.join()} | ${tripsPage.text.slice(0, 200)}`);
    const form = await admin.get("/trips/new");
    check("the trip form asks for first and last name, and for revenue, supplier cost and commission with their currencies", ["firstName", "lastName", "revenueAmount", "revenueCurrency", "costAmount", "costCurrency", "commissionAmount", "commissionCurrency"].every((n) => form.html.includes(`name="${n}"`)) && form.text.includes("Total amount paid for the trip (revenue)"), form.text.slice(0, 200));
    check("the trip's dates can be in the future (a booked trip): the browser is not told to stop at today", /name="dateFrom"/.test(form.html) && !/name="date(From|To)"[^>]*max=/.test(form.html) && !/max="[^"]*"[^>]*name="date(From|To)"/.test(form.html), form.html.match(/<input[^>]*name="date(From|To)"[^>]*>/g)?.join(" "));
    const supplier = await col("suppliers").findOne({ name: /\(test\)$/, active: true });
    const trip = {
      firstName: "Test", lastName: "Past Example", phone: "", email: "test-past@example.invalid", destinations: "Rajasthan (past test)", dateFrom: plus(-200), dateTo: plus(-188), tripType: "holiday", adults: "2", children: "1", source: "referral", referredBy: "Asha (test)",
      revenueAmount: "8,400", revenueCurrency: "AUD", costAmount: "350,000", costCurrency: "INR", costRate: "50", costRateSource: "typed", commissionAmount: "-200", commissionCurrency: "AUD",
      supplierId: supplier?._id ?? "", supplierRef: "  TD   4471 ", notes: "Loved the palace hotels.", contactOn: plus(30),
    };
    const count0 = await col("trips").countDocuments({});
    const inq0 = await col("inquiries").countDocuments({});
    await admin.submit("/trips/new", 'name="destinations"', { ...trip, revenueAmount: "" }, "Add trip");
    await admin.submit("/trips/new", 'name="destinations"', { ...trip, costAmount: "" }, "Add trip");
    check("revenue and what was paid to the supplier are both needed (0 when not known): without them nothing is saved", (await col("trips").countDocuments({})) === count0 && !(await col("customers").findOne({ email: "test-past@example.invalid" })));
    const saved = await admin.submit("/trips/new", 'name="destinations"', trip, "Add trip");
    const c = await col("customers").findOne({ email: "test-past@example.invalid" });
    const tr = c ? await col("trips").findOne({ customerId: c._id }) : null;
    const trip1 = () => col("trips").findOne({ _id: tr._id });
    const tripHist = async (id = tr._id) => (await col("activity").find({ tripId: id }).sort({ at: 1 }).toArray()).map((x) => x.text);
    const lastLine = async (id = tr._id) => (await col("activity").find({ tripId: id }).sort({ at: -1 }).limit(1).next())?.text;
    const hist = tr ? await tripHist() : [];
    const tPage = `/trips/${tr?._id}`;
    const year = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric" }).format(new Date());
    check(
      "a past trip is added as a trip (no inquiry is made), with the customer's first and last name, the supplier, how they found us, and whoever added it looking after it",
      !!tr && saved.path.startsWith(tPage) && saved.text.includes(`Trip ${tr.tripNo} added.`) && c.firstName === "Test" && c.lastName === "Past Example" && c.name === "Test Past Example" && (await col("inquiries").countDocuments({})) === inq0 && !tr.inquiryId &&
        tr.source === "referral" && tr.referredBy === "Asha (test)" && tr.adults === 2 && tr.children === 1 && tr.dateFrom === plus(-200) && tr.dateTo === plus(-188) && tr.ownerId === me._id && (!supplier || (tr.supplierId === supplier._id && tr.supplierName === supplier.name)),
      `${saved.path} ${JSON.stringify(c ?? {}).slice(0, 200)} ${JSON.stringify(tr ?? {}).slice(0, 300)}`,
    );
    check(
      "it gets a JU trip number for the year it was added, keeps the supplier's reference tidied, and its history starts with what was added",
      new RegExp(`^JU-${year}-\\d{3,}$`).test(tr.tripNo ?? "") && tr.supplierRef === "TD 4471" && saved.text.includes(tr.tripNo) && saved.text.includes("supplier ref TD 4471") && hist[0].startsWith("Past trip added: ") && hist[0].includes("(Referral)") && hist[0].includes("Supplier's reference: TD 4471."),
      `${tr.tripNo} ${tr.supplierRef} | ${hist[0]}`,
    );
    check(
      "its money is kept in each currency with the AUD value: revenue, supplier cost at the typed rate, and a negative commission",
      tr?.money?.revenue?.aud === 8400 && tr.money.cost?.amount === 350000 && tr.money.cost.currency === "INR" && tr.money.cost.rate === 50 && tr.money.cost.rateSource === "typed" && tr.money.cost.aud === 7000 && tr.money.commission?.aud === -200 &&
        hist.includes("Trip money: revenue AUD 8,400, supplier INR 350,000 (AUD 7,000 at 50), commission AUD -200. Profit AUD 1,200."),
      `${JSON.stringify(tr?.money ?? {}).slice(0, 400)} | ${hist.join(" | ")}`,
    );
    const task = c ? await col("tasks").findOne({ customerId: c._id }) : null;
    check("the day to get in touch again becomes a task for you, on the customer", task?.forId === me._id && task.dueOn === plus(30) && task.status === "open" && !task.tripId && task.text.includes("Rajasthan (past test)"), JSON.stringify(task ?? {}));
    const travelledTab = await admin.get("/trips?tab=travelled");
    const allInquiries = await admin.get("/inquiries?tab=all");
    check(
      "its page shows it as Travelled with its trip money and profit, and that it was added with no inquiry; it is under Travelled on Trips and nowhere on Inquiries",
      saved.text.includes("Travelled") && saved.text.includes("Came back") && saved.text.includes("Added directly, with no inquiry") && saved.text.includes("Trip money") && saved.text.includes("INR 350,000 (AUD 7,000 at 50)") && saved.text.includes("AUD 1,200") && travelledTab.text.includes("Rajasthan (past test)") && !allInquiries.text.includes("Rajasthan (past test)"),
      saved.text.slice(0, 300),
    );
    const cust = await admin.get(`/customers/${c?._id}`);
    check(
      "the customer's page lists the trip under Trips (and no inquiries), has their first and last name to edit, and offers to add another trip",
      section(cust, "Trips").includes("Rajasthan (past test)") && section(cust, "Trips").includes(tr.tripNo) && section(cust, "Inquiries").includes("No inquiries.") && cust.html.includes(`href="/trips/new?customer=${c._id}"`) && /name="firstName"[^>]*value="Test"/.test(cust.html) && /name="lastName"[^>]*value="Past Example"/.test(cust.html),
      cust.text.slice(0, 300),
    );

    // Changing the trip money afterwards, on the trip. Every amount is needed; 0 is a real answer.
    const base = { revenueAmount: "9,000", revenueCurrency: "AUD", costAmount: "7,000", costCurrency: "AUD", commissionCurrency: "AUD", supplierId: supplier?._id ?? "" };
    const blank = await admin.submit(tPage, 'name="revenueAmount"', { ...base, commissionAmount: "" }, "Save trip money");
    check("a blank commission is refused, asking for 0 instead, and nothing changes", blank.text.includes("The commission is needed. Put 0 if there was none.") && (await trip1()).money.revenue.aud === 8400, blank.text.slice(0, 200));
    const changed = await admin.submit(tPage, 'name="revenueAmount"', { ...base, commissionAmount: "0" }, "Save trip money");
    const t2 = await trip1();
    check("the trip money can be changed on the trip, with 0 commission", changed.text.includes("Trip money saved.") && t2.money.revenue.aud === 9000 && t2.money.cost.aud === 7000 && t2.money.commission.aud === 0 && (await lastLine()) === "Trip money: revenue AUD 9,000, supplier AUD 7,000, commission AUD 0. Profit AUD 2,000.", changed.text.slice(0, 200));
    const wrong = await admin.submit(tPage, 'name="revenueAmount"', { revenueAmount: "lots", revenueCurrency: "AUD" }, "Save trip money");
    check("an amount that is not a number is refused, and nothing changes", wrong.text.includes("The trip's revenue should be a number") && (await trip1()).money.revenue.aud === 9000, wrong.text.slice(0, 200));

    // References and documents.
    const found1 = await admin.get(`/trips?q=${encodeURIComponent(tr.tripNo)}`);
    const found2 = await admin.get(`/trips?q=${encodeURIComponent("TD 4471")}`);
    const found3 = await admin.get(`/trips?q=${encodeURIComponent("test past example")}`);
    check("searching Trips finds it by its JU number, by the supplier's reference and by the customer, whichever tab it is under", found1.text.includes("Rajasthan (past test)") && found2.text.includes("Rajasthan (past test)") && found3.text.includes("Rajasthan (past test)"), `${found1.text.slice(0, 200)} || ${found2.text.slice(0, 200)}`);
    const refSaved = await admin.submit(tPage, 'name="supplierRef"', { supplierRef: "TD-4471-B" }, "Save");
    check("the supplier's reference can be changed on the trip", refSaved.text.includes("Supplier's reference saved.") && (await trip1()).supplierRef === "TD-4471-B" && (await lastLine()) === "Supplier's reference: TD-4471-B.", refSaved.text.slice(0, 200));
    const pdfFile = (name) => new File([`%PDF-1.4\n% flow test ${randomBytes(4).toString("hex")}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`], name, { type: "application/pdf" });
    const docAdded = await admin.submit(tPage, 'name="kind"', { kind: "invoice", note: "Balance invoice (test)", file: pdfFile("Balance invoice.pdf") }, "Add document");
    const withDoc = await trip1();
    const doc = withDoc.documents?.[0];
    const dl = doc ? await fetch(`${BASE}${tPage}/documents/${doc.id}/file`, { headers: { cookie: admin.header() } }) : null;
    const dlText = dl ? Buffer.from(await dl.arrayBuffer()).toString("latin1") : "";
    check(
      "an invoice can be added to a past trip, is kept with the trip's files, is listed, opens for a signed-in person, and is in the history",
      docAdded.text.includes("Balance-invoice.pdf added.") && withDoc.documents.length === 1 && doc.kind === "invoice" && doc.note === "Balance invoice (test)" && doc.file.key.startsWith(`trips/${tr._id}/documents/`) && (await store.has(doc.file.key)) && docAdded.text.includes("Balance invoice (test)") && dl?.status === 200 && dlText.startsWith("%PDF") &&
        (await lastLine()) === "Document added: Invoice, Balance-invoice.pdf (Balance invoice (test)).",
      `${docAdded.text.slice(0, 200)} ${dl?.status} ${doc?.file?.key}`,
    );
    const anon = doc ? await fetch(`${BASE}${tPage}/documents/${doc.id}/file`, { redirect: "manual" }) : null;
    await anon?.arrayBuffer();
    check("a document can't be opened without signing in", anon && anon.status !== 200, anon?.status);
    const notOk = await admin.submit(tPage, 'name="kind"', { kind: "ticket", file: new File(["just some text"], "notes.txt", { type: "text/plain" }) }, "Add document");
    check("a file that isn't a PDF, Word file or picture is refused", notOk.text.includes("notes.txt can't be used.") && (await trip1()).documents.length === 1, notOk.text.slice(0, 200));

    // ---- a trip's status follows its dates: nothing to press, and no overnight job to wait for
    const count = async () => col("trips").countDocuments({ customerId: c._id });
    const zero = { revenueAmount: "0", revenueCurrency: "AUD", costAmount: "0", costCurrency: "AUD", commissionAmount: "0", commissionCurrency: "AUD" };
    const bk = await admin.submit(`/trips/new?customer=${c._id}`, 'name="destinations"', { destinations: "Goa (past test)", dateFrom: plus(3), dateTo: plus(20), adults: "2", children: "0", source: "referral", tripType: "holiday", ...zero }, "Add trip");
    const goa = await col("trips").findOne({ customerId: c._id, destinations: "Goa (past test)" });
    const gPage = `/trips/${goa?._id}`;
    const inProgress = await admin.get("/trips");
    check(
      "a trip that is booked and has not left yet is In progress, with its own JU number, and is the first thing on Trips",
      !!goa && bk.path.startsWith(gPage) && bk.text.includes("In progress") && bk.text.includes("Leaves in 3 days") && /^JU-\d{4}-\d{3,}$/.test(goa.tripNo) && goa.tripNo !== tr.tripNo && goa.money?.revenue?.aud === 0 && inProgress.text.includes("Goa (past test)") && !inProgress.text.includes("Rajasthan (past test)"),
      `${bk.text.slice(0, 200)} ${JSON.stringify(goa ?? {}).slice(0, 200)}`,
    );
    const goaHome = await admin.get("/");
    check("a trip is not a follow-up: it is not in the Follow-ups lists", !goaHome.html.includes(`href="${gPage}"`), goaHome.text.slice(0, 200));
    await col("trips").updateOne({ _id: goa._id }, { $set: { dateFrom: plus(-2), dateTo: plus(5) } }); // as if five days had passed
    const transit = await admin.get(gPage);
    const transitTab = await admin.get("/trips?tab=in_transit");
    check("from the day it starts it is In transit, saying when they are back", transit.text.includes("In transit") && transit.text.includes("Back in 5 days") && transitTab.text.includes("Goa (past test)") && !(await admin.get("/trips")).text.includes("Goa (past test)"), transit.text.slice(0, 200));
    await col("trips").updateOne({ _id: goa._id }, { $set: { dateTo: plus(0) } });
    check("on its last day it is still In transit", (await admin.get(gPage)).text.includes("Back today"));

    // ---- editing a trip: dates and who is going
    await admin.submit(`/customers/${c._id}`, "Add traveller", { firstName: "Test", lastName: "Kiran", relation: "Son", age: "9" });
    const kiran = (await col("customers").findOne({ _id: c._id })).travellers[0];
    const editPage = await admin.get(`${gPage}/edit`);
    const details = { destinations: "Goa (past test)", adults: "2", children: "1", notes: "Beach side rooms." };
    const badDates = await admin.submit(`${gPage}/edit`, 'name="destinations"', { ...details, dateFrom: plus(-1), dateTo: plus(-20) }, "Save trip");
    // What the refused form says, and that it keeps what was typed, is checked in a real browser (npm run browser-check).
    check("the edit page offers the customer's travellers, and dates the wrong way round save nothing", editPage.text.includes("Test Kiran (Son), 9") && !badDates.text.includes("Saved.") && (await col("trips").findOne({ _id: goa._id })).dateTo === plus(0) && (await col("trips").findOne({ _id: goa._id })).dateFrom !== plus(-1), badDates.text.slice(0, 200));
    const edited = await admin.submit(`${gPage}/edit`, 'name="destinations"', { ...details, dateFrom: plus(-20), dateTo: plus(-1), travellerIds: kiran.id }, "Save trip");
    const goa2 = await col("trips").findOne({ _id: goa._id });
    check(
      "saving the new dates and who is going changes the trip and its status: the day after it ends it is Travelled",
      edited.path.startsWith(gPage) && edited.text.includes("Saved.") && goa2.dateFrom === plus(-20) && goa2.dateTo === plus(-1) && goa2.children === 1 && goa2.travellerIds.join() === kiran.id && goa2.notes === "Beach side rooms." && edited.text.includes("Travelled") && edited.text.includes("Came back") && edited.text.includes("Test Kiran (Son), 9") && (await lastLine(goa._id)).startsWith("Details changed: dates, travellers, notes. Now "),
      `${edited.text.slice(0, 200)} | ${await lastLine(goa._id)}`,
    );

    const again = { ...trip, firstName: "Test Past", lastName: "Again", destinations: "Kerala (past test)", contactOn: "", revenueAmount: "0", costAmount: "0", commissionAmount: "0" };
    await admin.submit("/trips/new", 'name="destinations"', again, "Add trip");
    check("the same email again is caught before anything is saved", (await count()) === 2 && !(await col("customers").findOne({ name: "Test Past Again" })));
    const added = await admin.submit("/trips/new", 'name="destinations"', { ...again, dupChoice: `use:${c._id}` }, "Add trip");
    const kerala = await col("trips").findOne({ customerId: c._id, destinations: "Kerala (past test)" });
    check("choosing the customer on file adds the trip to them", (await count()) === 3 && added.path.startsWith(`/trips/${kerala?._id}`) && !(await col("customers").findOne({ name: "Test Past Again" })), added.path);

    // The customer paid the supplier directly: the amount is typed once, and the supplier paid us a commission.
    const dir = await admin.submit(`/trips/new?customer=${c._id}`, 'name="destinations"', { destinations: "Goa (direct test)", dateFrom: plus(-40), dateTo: plus(-33), adults: "2", children: "0", source: "referral", referredBy: "Asha (test)", tripType: "holiday", paidTo: "supplier", revenueAmount: "100,000", revenueCurrency: "INR", revenueRate: "50", revenueRateSource: "typed", commissionAmount: "150", commissionCurrency: "AUD" }, "Add trip");
    const d = await col("trips").findOne({ customerId: c._id, destinations: "Goa (direct test)" });
    const dHist = d ? await lastLine(d._id) : "";
    check(
      "a trip paid to the supplier directly keeps one amount as both what the customer paid and the supplier cost, and the profit is the commission",
      dir.text.includes(`Trip ${d?.tripNo} added.`) && d?.money?.paidTo === "supplier" && d.money.revenue.aud === 2000 && d.money.cost.aud === 2000 && d.money.cost.currency === "INR" && d.money.commission.aud === 150 && dHist === "Trip money: the customer paid the supplier directly INR 100,000 (AUD 2,000 at 50), commission AUD 150. Profit AUD 150.",
      `${JSON.stringify(d?.money ?? {}).slice(0, 300)} | ${dHist}`,
    );
    check("its trip page says the customer paid the supplier directly", dir.text.includes("The supplier directly") && dir.text.includes("Total the customer paid the supplier") && dir.text.includes("Commission the supplier paid us") && dir.text.includes("AUD 150"), dir.text.slice(0, 300));

    // ---- cancelling
    const kPage = `/trips/${kerala._id}`;
    const noWhy = await admin.submit(kPage, 'name="reason"', { reason: " " }, "Cancel the trip");
    check("cancelling a trip needs a reason", noWhy.text.includes("Say why the trip was cancelled.") && !(await col("trips").findOne({ _id: kerala._id })).cancelled, noWhy.text.slice(0, 200));
    const kBefore = await admin.get(kPage);
    const noMoneySaid = await admin.submit(kPage, 'name="reason"', { reason: "Visa refused (test)" }, "Cancel the trip");
    check("a trip with money recorded can't be cancelled without saying what happened to the money", kBefore.text.includes("What happened to the money?") && noMoneySaid.text.includes("Say what happened to the money: refunded, kept, or part kept.") && !(await col("trips").findOne({ _id: kerala._id })).cancelled, noMoneySaid.text.slice(0, 200));
    const anBefore = await admin.get(`/analytics?fy=all`);
    const off = await admin.submit(kPage, 'name="reason"', { reason: "Visa refused (test)", money: "kept" }, "Cancel the trip");
    const kOff = await col("trips").findOne({ _id: kerala._id });
    const cancelledTab = await admin.get("/trips?tab=cancelled");
    check(
      "a cancelled trip stays on record as Cancelled with the reason and who, keeps its money when nothing was refunded, and moves to the Cancelled tab",
      off.text.includes("Trip cancelled. Nothing was refunded, so the trip money stays as it is.") && kOff.cancelled?.reason === "Visa refused (test)" && kOff.cancelled.byName === "Test Admin" && kOff.cancelled.money === "kept" && !kOff.cancelled.moneyBefore && !!kOff.money && off.text.includes("Cancelled") && off.text.includes("Visa refused (test)") && (await lastLine(kerala._id)) === "Trip cancelled: Visa refused (test). Nothing was refunded, so the trip money stays as it is." && cancelledTab.text.includes("Kerala (past test)") && !(await admin.get("/trips?tab=travelled")).text.includes("Kerala (past test)"),
      off.text.slice(0, 300),
    );

    // ---- the team on a trip: tasks, notes and handing over, as on an inquiry
    const setTask = await admin.submit(tPage, "Ask Travel Dilse for the Munnar", { text: "Send the feedback form (test)", forId: other._id, dueOn: plus(2) }, "Add task");
    const tTask = await col("tasks").findOne({ tripId: tr._id });
    const everyone = await admin.get("/?who=all");
    check(
      "a task for someone is saved on the trip, written in its history, and shows on Follow-ups with a link to the trip",
      tTask?.status === "open" && tTask.forId === other._id && tTask.customerId === c._id && !tTask.inquiryId && setTask.text.includes("Task added for Test Staff.") && (await lastLine()).startsWith("Task for Test Staff: Send the feedback form (test) (by ") && everyone.text.includes("Send the feedback form (test)") && everyone.html.includes(`href="${tPage}"`),
      `${setTask.text.slice(0, 200)} | ${await lastLine()}`,
    );
    const doneTask = await admin.submit(tPage, `value="${tTask._id}"`, {}, "Done");
    check("ticking it done on the trip closes it and writes it in the trip's history", (await col("tasks").findOne({ _id: tTask._id })).status === "done" && doneTask.text.includes("Done: Send the feedback form (test)") && (await lastLine()) === "Task done: Send the feedback form (test)", doneTask.text.slice(0, 200));
    const noted = await admin.submit(tPage, 'name="text"', { text: "They want Ladakh next year (test).", forId: other._id });
    const note = await col("activity").findOne({ tripId: tr._id, kind: "note" });
    check("a note on a trip, for someone, is in its history and waits for them to see it", noted.text.includes("Note added for Test Staff.") && note?.forId === other._id && !note.seenAt && !note.inquiryId && noted.text.includes("They want Ladakh next year (test)."), noted.text.slice(0, 200));
    const handed = await admin.submit(tPage, 'name="to"', { to: other._id, note: "Yours from here (test)." }, "Hand over");
    const custAfter = await admin.get(`/customers/${c._id}`);
    check(
      "a trip can be handed over, with the note in its history",
      handed.text.includes("Handed over to Test Staff.") && (await trip1()).ownerId === other._id && (await lastLine()) === "Handed over from Test Admin to Test Staff. Yours from here (test)." && handed.text.includes("looked after by Test Staff"),
      `${handed.text.slice(0, 200)} | ${await lastLine()}`,
    );
    check("with no open inquiry and no unfinished trip, the customer page says nobody is looking after them right now", custAfter.text.includes("No open inquiries or unfinished trips, so nobody is looking after this customer right now."), custAfter.text.slice(0, 300));

    // Only admins delete a document, and its file goes too.
    const docNow = (await trip1()).documents[0];
    const gone = await admin.submit(tPage, `value="${docNow.id}"`, {}, "Delete for good");
    const after = await fetch(`${BASE}${tPage}/documents/${docNow.id}/file`, { headers: { cookie: admin.header() } });
    await after.arrayBuffer();
    check("an admin can delete a document: it can't be opened any more and its file is gone", gone.text.includes("Document deleted.") && (await trip1()).documents.length === 0 && after.status === 404 && !(await store.has(docNow.file.key)), `${gone.text.slice(0, 160)} ${after.status}`);

    // ---- Analytics: admins only, adding up the trips that have money
    const an = await admin.get(`/analytics?fy=all`);
    check(
      "Analytics adds up revenue, supplier cost and profit from trips, splits out trips paid to suppliers directly, flags the trips with revenue 0 but not a cancelled one (there 0 is a real answer), says a cancelled trip is counted, and lists by supplier and destination",
      an.text.includes("Who the customer paid") && an.text.includes("Paid to the supplier directly") && an.text.includes("$2,150") && an.text.includes("$11,000") && an.text.includes("$2,000 of it paid to suppliers directly") &&
        an.text.includes("Analytics") && an.text.includes("$9,000") && an.text.includes("$7,000") && an.text.includes("$2,000") && anBefore.text.includes("2 trips have revenue entered as 0 (not known)") && an.text.includes("1 trip has revenue entered as 0 (not known)") && an.text.includes("Includes 1 cancelled trip, with the money left on it.") && an.text.includes("By supplier") && an.text.includes("Rajasthan (past test)") && an.html.includes('aria-label="Profit each month"'),
      an.text.slice(0, 500),
    );
    const back = await admin.submit(kPage, "Undo the cancellation", {}, "Undo the cancellation");
    check("a cancellation made by mistake can be undone, and the status goes back to what the dates say", back.text.includes("The trip is going ahead again.") && !back.text.includes("money is back") && !(await col("trips").findOne({ _id: kerala._id })).cancelled && back.text.includes("Travelled") && (await lastLine(kerala._id)) === "Cancellation undone: the trip is going ahead.", back.text.slice(0, 200));

    // ---- cancelling a trip that has money: refunded, undone, changed by hand, part kept
    const dPage = `/trips/${d._id}`;
    const dTrip = () => col("trips").findOne({ _id: d._id });
    const refunded = await admin.submit(dPage, 'name="reason"', { reason: "Customer pulled out (test)", money: "refunded" }, "Cancel the trip");
    const dOff = await dTrip();
    const anOff = await admin.get(`/analytics?fy=all`);
    check(
      "cancelling with everything refunded sets the trip money to 0, keeps what it was, and says so on the page and in the history",
      refunded.text.includes("Trip cancelled. Everything was refunded, so the trip money is now 0.") && dOff.cancelled?.money === "refunded" && [dOff.money.revenue, dOff.money.cost, dOff.money.commission].every((a) => a.amount === 0 && a.aud === 0) && dOff.money.revenue.currency === "INR" && dOff.money.paidTo === "supplier" &&
        dOff.cancelled.moneyBefore?.revenue.aud === 2000 && dOff.cancelled.moneyBefore.commission.aud === 150 && refunded.text.includes("Everything was refunded, so the trip money is 0.") && refunded.text.includes("Before that the customer had paid INR 100,000") && !refunded.text.includes("shows as not known") &&
        (await lastLine(d._id)) === "Trip cancelled: Customer pulled out (test). Everything was refunded, so the trip money is now 0.",
      `${refunded.text.slice(0, 200)} | ${JSON.stringify(dOff.cancelled ?? {}).slice(0, 200)} | ${await lastLine(d._id)}`,
    );
    check("Analytics stops counting the refunded money, and does not call that trip's 0 revenue not known", anOff.text.includes("$9,000") && !anOff.text.includes("$11,000") && anOff.text.includes("2 trips have revenue entered as 0 (not known)") && anOff.text.includes("Includes 1 cancelled trip"), anOff.text.slice(0, 600));
    const dBack = await admin.submit(dPage, "Undo the cancellation", {}, "Undo the cancellation");
    const dOn = await dTrip();
    check(
      "undoing that cancellation puts the trip money back to what it was",
      refunded.text.includes("The trip money goes back to what it was before the cancellation.") && dBack.text.includes("The trip is going ahead again. The trip money is back to what it was before the cancellation.") && !dOn.cancelled && dOn.money.revenue.aud === 2000 && dOn.money.revenue.amount === 100000 && dOn.money.cost.aud === 2000 && dOn.money.commission.aud === 150 && dOn.money.paidTo === "supplier" &&
        (await lastLine(d._id)) === "Cancellation undone: the trip is going ahead. The trip money is back to what it was before the cancellation.",
      `${dBack.text.slice(0, 200)} | ${JSON.stringify(dOn.money ?? {}).slice(0, 200)}`,
    );
    const dMoney = { paidTo: "supplier", revenueCurrency: "INR", revenueRate: "50", revenueRateSource: "typed", commissionCurrency: "AUD" };
    await admin.submit(dPage, 'name="reason"', { reason: "Customer pulled out (test)", money: "refunded" }, "Cancel the trip");
    await admin.submit(dPage, 'name="revenueAmount"', { ...dMoney, revenueAmount: "10,000", commissionAmount: "0" }, "Save trip money");
    const byHand = await dTrip();
    const dBack2 = await admin.submit(dPage, "Undo the cancellation", {}, "Undo the cancellation");
    check(
      "money changed by hand after a refund is what stands: undoing the cancellation does not put the old amounts over it",
      byHand.money.revenue.aud === 200 && !!byHand.cancelled && !byHand.cancelled.moneyBefore && dBack2.text.includes("The trip is going ahead again.") && (await lastLine(d._id)) === "Cancellation undone: the trip is going ahead." && (await dTrip()).money.revenue.aud === 200 && !(await dTrip()).cancelled,
      `${JSON.stringify(byHand.cancelled ?? {}).slice(0, 200)} | ${byHand.money.revenue.aud} | ${await lastLine(d._id)}`,
    );
    await admin.submit(dPage, 'name="revenueAmount"', { ...dMoney, revenueAmount: "100,000", commissionAmount: "150" }, "Save trip money");
    const part = await admin.submit(dPage, 'name="reason"', { reason: "Customer pulled out (test)", money: "change" }, "Cancel the trip");
    const dPart = await dTrip();
    check(
      "cancelling with part kept leaves the money as it is and goes straight to it, with its form open to change",
      part.path.includes("money=open") && part.text.includes("Trip cancelled. Now change the trip money to what was kept.") && dPart.cancelled?.money === "change" && !dPart.cancelled.moneyBefore && dPart.money.revenue.aud === 2000 && /<section id="money"[\s\S]*?<details[^>]*\bopen\b/.test(part.html) && part.text.includes("Part was kept. The trip money should show what was kept"),
      `${part.path} ${part.text.slice(0, 200)}`,
    );
    await admin.submit(dPage, "Undo the cancellation", {}, "Undo the cancellation");
    check("after all that the trip is as it was: going ahead, with its money", !(await dTrip()).cancelled && (await dTrip()).money.revenue.aud === 2000 && (await dTrip()).money.commission.aud === 150);

    const staff = new Browser("staff");
    if ((await staff.get("/")).path !== "/") await signIn(staff, STAFF, state.pw.staff);
    const seen = await staff.submit("/", `value="${note._id}"`, {}, "Seen");
    check("the person a trip note is for sees it on Follow-ups, with a link to the trip, and can mark it seen", !!(await col("activity").findOne({ _id: note._id })).seenAt && seen.text.includes("Marked as seen."), seen.text.slice(0, 200));
    // An earlier phase makes the test staff person an admin; make them staff just for these checks.
    const was = other.role;
    await col("users").updateOne({ email: STAFF }, { $set: { role: "staff" } });
    try {
      const blocked = await staff.get("/analytics");
      check("staff see no Analytics link and are turned away from it", blocked.path === "/" && !blocked.html.includes('href="/analytics"') && an.html.includes('href="/analytics"'), blocked.path);
      const upload = await staff.submit(tPage, 'name="kind"', { kind: "ticket", file: pdfFile("e-ticket.pdf") }, "Add document");
      check("staff see Trips and a trip's documents and can add one, but can't delete", blocked.html.includes('href="/trips"') && upload.text.includes("e-ticket.pdf added.") && upload.text.includes("Add a document") && !upload.text.includes("Delete for good"), upload.text.slice(0, 200));
    } finally {
      await col("users").updateOne({ email: STAFF }, { $set: { role: was } });
    }
  },

  // ------------------------------------------------------------ change password
  async e() {
    const admin = new Browser("admin");
    const account = await admin.get("/account");
    check("Account shows your name, email and role", account.text.includes(ADMIN) && account.text.includes("Admin") && account.text.includes("Change password"));
    const before = (await person(ADMIN)).passwordHash;
    await admin.submit("/account", 'name="current"', { current: "nope-nope-nope", password: state.pw.two, confirm: state.pw.two });
    check("changing the password needs the right current password (nothing saved)", (await person(ADMIN)).passwordHash === before);
    const second = new Browser("second");
    await signIn(second, ADMIN, state.pw.one);
    check("a second device is signed in too", (await second.get("/")).path === "/");
    await admin.submit("/account", 'name="current"', { current: state.pw.one, password: state.pw.two, confirm: state.pw.two });
    if ((await person(ADMIN)).passwordHash !== before) state.adminPw = state.pw.two;
    check("changing the password keeps this device in and signs the other out", (await person(ADMIN)).passwordHash !== before && (await admin.get("/")).path === "/" && (await second.get("/")).path === "/login");
  },

  // ------------------------------------------------------------ forgot and reset password
  async f() {
    const anon = new Browser("anon");
    const admin = new Browser("admin");
    const unknown = await anon.submit("/forgot", 'name="email"', { email: "nobody@example.invalid" });
    const forgot = await anon.submit("/forgot", 'name="email"', { email: ADMIN });
    const mail = await lastEmail(ADMIN, "reset");
    check("forgot password says the same thing for a known and an unknown email", forgot.text.includes("If that email has an account") && unknown.text.includes("If that email has an account"));
    check("a reset link is emailed for the real account only", !!linkToken(mail) && !(await lastEmail("nobody@example.invalid", "reset")));
    const done = await anon.submit(`/reset?token=${linkToken(mail)}`, 'name="confirm"', { password: state.pw.three, confirm: state.pw.three });
    if (done.path.startsWith("/login?reset=1")) state.adminPw = state.pw.three;
    check("the reset link sets a new password and signs every device out", done.path.startsWith("/login?reset=1") && (await admin.get("/")).path === "/login", done.path);
    const old = await anon.submit("/login", 'name="password"', { email: ADMIN, password: state.pw.two });
    check("the old password no longer works", old.path.startsWith("/login?error=1"), old.path);
    const fresh = await signIn(admin, ADMIN, state.pw.three);
    check("the new password works", fresh.step === "code" && fresh.r.path === "/", fresh.r.path);
  },

  // ------------------------------------------------------------ sign out, and the limits on guessing
  async g() {
    const me = await person(ADMIN);
    // The earlier phases used up the test admin's sign-in tries for this quarter hour. Start a fresh count.
    await col("rate_limits").deleteMany({ _id: { $in: [`login-email:${ADMIN}`, `signin-code:${me._id}`] } });
    const admin = new Browser("admin");
    if ((await admin.get("/")).path !== "/") await signIn(admin, ADMIN, state.adminPw);
    const out = await admin.submit("/", "Sign out");
    check("Sign out ends the session", out.path === "/login" && (await admin.get("/")).path === "/login", out.path);
    const hammer = new Browser("hammer");
    let last = "";
    for (let i = 0; i < 11; i++) last = (await hammer.submit("/login", 'name="password"', { email: "hammer@example.invalid", password: "x" })).path;
    check("the 11th sign-in try for one email in 15 minutes is blocked", last.startsWith("/login?error=limit"), last);
    const locker = new Browser("locker");
    await locker.submit("/login", 'name="password"', { email: ADMIN, password: state.adminPw });
    let lock = "";
    for (let i = 0; i < 6 && !lock.startsWith("/login?error=code-locked"); i++) lock = (await locker.submit("/login/code", 'name="code"', { code: "000001" })).path;
    check("five wrong codes end that code", lock.startsWith("/login?error=code-locked"), lock);
  },

  // ------------------------------------------------------------ clean up everything the test made
  async z() {
    const users = await col("users").find({ email: TEST_EMAIL }).toArray();
    const ids = users.map((u) => u._id);
    const removed = {
      tokens: (await col("tokens").deleteMany({ userId: { $in: ids } })).deletedCount,
      outbox: (await col("outbox").deleteMany({ to: TEST_EMAIL })).deletedCount,
      rate_limits: (
        await col("rate_limits").deleteMany({
          // Counters for the test addresses, for this computer's own address, and for the test people.
          $or: [{ _id: /example\.invalid$/ }, { _id: /^(login|forgot)-ip:(::1|::ffff:127\.0\.0\.1|127\.0\.0\.1|unknown)$/ }, { _id: { $in: ids.flatMap((i) => [`signin-code:${i}`, `signin-resend:${i}`, `change-password:${i}`]) } }],
        })
      ).deletedCount,
      users: (await col("users").deleteMany({ _id: { $in: ids } })).deletedCount,
    };
    // Test customers (by their made-up emails and reserved phone numbers) with their inquiries and history.
    const testCustomers = (await col("customers").find({ $or: [{ email: TEST_EMAIL }, { phoneKey: { $in: TEST_PHONES } }] }, { projection: { _id: 1 } }).toArray()).map((c) => c._id);
    // Their rounds first: what was asked of suppliers, the versions made, and the files of both.
    const testInquiries = (await col("inquiries").find({ customerId: { $in: testCustomers } }, { projection: { _id: 1 } }).toArray()).map((q) => q._id);
    removed.roundFiles = 0;
    for (const id of testInquiries)
      for (const key of await store.list(`inquiries/${id}/`)) {
        await store.remove(key);
        removed.roundFiles++;
      }
    // Their trips' documents.
    const testTrips = (await col("trips").find({ customerId: { $in: testCustomers } }, { projection: { _id: 1 } }).toArray()).map((q) => q._id);
    for (const id of testTrips)
      for (const key of await store.list(`trips/${id}/`)) {
        await store.remove(key);
        removed.roundFiles++;
      }
    // The counters that limit tries on a customer's link: for the test versions, and for this computer's own address.
    const testVersions = (await col("versions").find({ customerId: { $in: testCustomers } }, { projection: { _id: 1 } }).toArray()).map((v) => v._id);
    await col("rate_limits").deleteMany({ $or: [{ _id: { $in: testVersions.map((v) => `link-answer:${v}`) } }, { _id: /^link-answer-ip:(::1|::ffff:127\.0\.0\.1|127\.0\.0\.1|unknown)$/ }] });
    removed.requests = (await col("supplier_requests").deleteMany({ customerId: { $in: testCustomers } })).deletedCount;
    removed.versions = (await col("versions").deleteMany({ customerId: { $in: testCustomers } })).deletedCount;
    removed.activity = (await col("activity").deleteMany({ customerId: { $in: testCustomers } })).deletedCount;
    removed.inquiries = (await col("inquiries").deleteMany({ customerId: { $in: testCustomers } })).deletedCount;
    removed.trips = (await col("trips").deleteMany({ customerId: { $in: testCustomers } })).deletedCount;
    removed.customers = (await col("customers").deleteMany({ _id: { $in: testCustomers } })).deletedCount;
    // Tasks about the test customers, and any set for or by the test people.
    removed.tasks = (await col("tasks").deleteMany({ $or: [{ customerId: { $in: testCustomers } }, { forId: { $in: ids } }, { createdBy: { $in: ids } }] })).deletedCount;
    // Test packages (with their files, in the bucket or on this computer) and suppliers: every one is named "... (test)".
    const testPackages = (await col("packages").find({ name: /\(test\)$/ }, { projection: { _id: 1 } }).toArray()).map((p) => p._id);
    removed.files = 0;
    for (const id of testPackages)
      for (const key of await store.list(`packages/${id}/`)) {
        await store.remove(key);
        removed.files++;
      }
    for (const id of testPackages) rmSync(path.resolve(".data/files/packages", id), { recursive: true, force: true });
    removed.packages = (await col("packages").deleteMany({ _id: { $in: testPackages } })).deletedCount;
    removed.suppliers = (await col("suppliers").deleteMany({ $or: [{ name: /\(test\)$/ }, { email: TEST_EMAIL }] })).deletedCount;
    // With no inquiries left, numbering starts again from the beginning.
    if ((await col("inquiries").countDocuments()) === 0) await col("counters").deleteOne({ _id: "inquiry" });
    if ((await col("trips").countDocuments()) === 0) await col("counters").deleteMany({ _id: /^trip-\d{4}$/ });
    await client.db(RESTORE_DB).dropDatabase();
    if (existsSync(BACKUP_FILE)) rmSync(BACKUP_FILE);
    // Settings go back to how the seed leaves them.
    // The usual markup goes back to what it was before the run (the run sets its own).
    await col("rate_limits").deleteMany({ _id: /^website-(ip:(::1|::ffff:127\.0\.0\.1|127\.0\.0\.1|unknown)|all:all)$/ });
    await col("settings").updateOne({ _id: "settings" }, { $unset: { websiteOwnerId: "" } });
    const markup = state.markupBefore;
    await col("settings").updateOne({ _id: "settings" }, markup === undefined ? { $set: { alertEmails: [ALERT_TO] }, $unset: { updatedBy: "" } } : markup === null ? { $set: { alertEmails: [ALERT_TO] }, $unset: { updatedBy: "", markupPct: "" } } : { $set: { alertEmails: [ALERT_TO], markupPct: markup }, $unset: { updatedBy: "" } });
    console.log("removed:", JSON.stringify(removed));
    const left = {};
    for (const n of ["users", "tokens", "outbox", "rate_limits", "settings", "customers", "inquiries", "trips", "activity", "counters", "packages", "suppliers", "supplier_requests", "versions", "tasks"]) left[n] = await col(n).countDocuments();
    let roundFilesLeft = 0;
    for (const id of testInquiries) roundFilesLeft += (await store.list(`inquiries/${id}/`)).length;
    for (const id of testTrips) roundFilesLeft += (await store.list(`trips/${id}/`)).length;
    let filesLeft = existsSync(".data/files/packages") ? readdirSync(".data/files/packages").filter((d) => testPackages.includes(d)).length : 0;
    for (const id of testPackages) filesLeft += (await store.list(`packages/${id}/`)).length;
    if (R2) left.filesInBucket = (await store.list("")).length;
    const testLeft =
      (await col("users").countDocuments({ email: TEST_EMAIL })) +
      (await col("outbox").countDocuments({ to: TEST_EMAIL })) +
      (await col("rate_limits").countDocuments({ _id: /example\.invalid/ })) +
      (await col("customers").countDocuments({ $or: [{ email: TEST_EMAIL }, { phoneKey: { $in: TEST_PHONES } }] })) +
      (await col("inquiries").countDocuments({ destinations: /\(test\)$/ })) +
      (await col("trips").countDocuments({ $or: [{ customerId: { $in: testCustomers } }, { destinations: /test\)$/ }] })) +
      (await col("activity").countDocuments({ customerId: { $in: testCustomers } })) +
      (await col("supplier_requests").countDocuments({ customerId: { $in: testCustomers } })) +
      (await col("versions").countDocuments({ customerId: { $in: testCustomers } })) +
      (await col("tasks").countDocuments({ $or: [{ customerId: { $in: testCustomers } }, { forId: { $in: ids } }, { createdBy: { $in: ids } }] })) +
      roundFilesLeft +
      (await col("packages").countDocuments({ name: /\(test\)$/ })) +
      (await col("suppliers").countDocuments({ name: /\(test\)$/ })) +
      filesLeft;
    const dbs = (await client.db("admin").command({ listDatabases: 1, nameOnly: true })).databases.map((d) => d.name);
    const s = await col("settings").findOne({ _id: "settings" });
    check("clean-up: no test people, customers, inquiries, trips, rounds, packages, files, suppliers, links, emails or counters left; the test restore database is gone", testLeft === 0 && !dbs.includes(RESTORE_DB) && !existsSync(BACKUP_FILE), JSON.stringify({ left, dbs }));
    check(`clean-up: problem alerts go to ${ALERT_TO} only`, s?.alertEmails?.join() === ALERT_TO && !s.updatedBy, JSON.stringify(s));
    console.log(`left in ${dbName}:`, JSON.stringify(left), "| databases:", dbs.join(", "));
    const failed = state.results.filter((r) => !r.ok);
    console.log(`\n${state.results.length - failed.length} of ${state.results.length} checks passed.${failed.length ? "\nFailed:\n" + failed.map((f) => `  (${f.phase}) ${f.name}`).join("\n") : ""}`);
    if (existsSync(STATE_FILE)) rmSync(STATE_FILE);
    return failed.length;
  },
};

// "all" leaves out y, which needs the app started with a made-up email key.
const wanted = process.argv[2] === "all" ? Object.keys(PHASES).filter((p) => p !== "y") : [process.argv[2]];
if (!wanted.every((p) => p in PHASES)) {
  console.error("Say which phase: a b c d i j k l m n o p q r s t u v w x y both team1 team2 team3 web trips e f g z, or all.");
  process.exit(2);
}
let failures = 0;
for (phase of wanted) {
  console.log(`\n== phase ${phase}`);
  state.results = state.results.filter((r) => r.phase !== phase); // a phase run again replaces its earlier results
  // Written down before the phase starts and ticked when it ends, so a phase that is cut short shows as a failure.
  const finished = { phase, name: `phase ${phase} ran to the end`, ok: false };
  if (phase !== "z") {
    state.results.push(finished);
    saveState();
  }
  try {
    failures += (await PHASES[phase]()) ?? 0;
    finished.ok = true;
  } catch (e) {
    console.log(`FAIL  phase ${phase} ran to the end  [${String(e.stack ?? e.message).slice(0, 400)}]`);
  }
  if (phase !== "z") saveState();
}
await client.close();
process.exit(failures || state.results.some((r) => !r.ok) ? 1 : 0);
