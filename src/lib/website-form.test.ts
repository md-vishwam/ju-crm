import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.SESSION_SECRET = "x".repeat(40);
});

const load = () => import("./website-form");

describe("the stamp against robots", () => {
  it("passes a form sent a few seconds after it was shown, and only then", async () => {
    const { checkStamp, formStamp } = await load();
    const shown = Date.UTC(2026, 11, 21, 6);
    const s = formStamp(shown);
    expect(checkStamp(s, shown + 1000)).toBe("fast");
    expect(checkStamp(s, shown + 5000)).toBe("ok");
    expect(checkStamp(s, shown + 25 * 3600 * 1000)).toBe("bad");
  });
  it("refuses a missing or made-up stamp", async () => {
    const { checkStamp, formStamp } = await load();
    const s = formStamp(Date.UTC(2026, 11, 21, 6));
    const later = Date.UTC(2026, 11, 21, 7);
    expect(checkStamp("", later)).toBe("bad");
    expect(checkStamp(s.replace(/^\d/, (d) => String((Number(d) + 1) % 10)), later)).toBe("bad");
    expect(checkStamp(s.slice(0, -1) + (s.endsWith("A") ? "B" : "A"), later)).toBe("bad");
  });
});

describe("what differs from the customer on file", () => {
  it("lists only what is different, ignoring case and spaces in the name", async () => {
    const { differences } = await load();
    const onFile = { name: "Asha Patel", phone: "+61 491 570 006", email: "asha@example.com" };
    expect(differences({ name: "asha  patel", phone: "+61 491 570 006" }, onFile)).toEqual([]);
    expect(differences({ name: "Asha P", email: "asha.p@example.com" }, onFile)).toEqual(['name "Asha P"', "email asha.p@example.com"]);
  });
});

describe("the website form's rules", () => {
  const base = { name: "Asha Patel", phone: "0491 570 006", kind: "custom", tripType: "holiday", destinations: "Kerala", flights: "unsure", adults: "2", children: "0" };
  it("needs a phone or an email", async () => {
    const { WebInquiryInput } = await load();
    const r = WebInquiryInput.safeParse({ ...base, phone: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("Please give us a phone number or an email address, so we can reply.");
  });
  it("needs at least one traveller and dates in order", async () => {
    const { WebInquiryInput } = await load();
    expect(WebInquiryInput.safeParse({ ...base, adults: "0" }).error?.issues[0].message).toBe("Please say how many people are travelling.");
    expect(WebInquiryInput.safeParse({ ...base, dateFrom: "2027-04-10", dateTo: "2027-04-01" }).error?.issues[0].message).toBe("The end date is before the start date.");
    expect(WebInquiryInput.safeParse(base).success).toBe(true);
  });
});
