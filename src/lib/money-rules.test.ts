import { describe, expect, it } from "vitest";
import { amountLine, moneyHistory, profitAud, readAmount, readLine, toAud } from "./money-rules";

describe("trip money", () => {
  it("reads amounts the way people type them", () => {
    expect(readAmount("8,400")).toBe(8400);
    expect(readAmount(" $8400.50 ")).toBe(8400.5);
    expect(readAmount("-1 200")).toBe(-1200);
    expect(readAmount("")).toBeUndefined();
    expect(readAmount("about 8k")).toBeNaN();
  });
  it("turns an amount into AUD with how many of the currency make 1 AUD", () => {
    expect(toAud(767856, "INR", 58.2)).toBe(13193.4);
    expect(toAud(8400, "AUD", 1)).toBe(8400);
  });
  it("needs a revenue, with 0 allowed for not known", () => {
    expect(readLine("revenue", {}, { required: true, signed: false })).toEqual({ ok: false, error: "The trip's revenue is needed. Put 0 if you don't know it." });
    const zero = readLine("revenue", { amount: "0", currency: "AUD" }, { required: true, signed: false });
    expect(zero.ok && zero.value?.aud).toBe(0);
  });
  it("needs every amount, with 0 as a real answer", () => {
    expect(readLine("cost", { amount: " ", currency: "AUD" }, { required: true, signed: false })).toEqual({ ok: false, error: "What was paid to the supplier is needed. Put 0 if nothing was paid to a supplier." });
    expect(readLine("commission", {}, { required: true, signed: true })).toEqual({ ok: false, error: "The commission is needed. Put 0 if there was none." });
    expect(readLine("commission", { amount: "0", currency: "AUD" }, { required: true, signed: true })).toEqual({ ok: true, value: { amount: 0, currency: "AUD", rate: 1, rateSource: "same", aud: 0 } });
  });
  it("lets only commission be negative", () => {
    expect(readLine("cost", { amount: "-5", currency: "AUD" }, { required: false, signed: false })).toEqual({ ok: false, error: "What was paid to the supplier can't be below 0." });
    const c = readLine("commission", { amount: "-250", currency: "AUD" }, { required: false, signed: true });
    expect(c.ok && c.value?.aud).toBe(-250);
  });
  it("uses the bank's rate unless one was typed, and asks for a rate when there is none", () => {
    const bank = readLine("cost", { amount: "60275", currency: "INR", rate: "60.275", rateSource: "ecb" }, { required: false, signed: false, lookupRate: 60.275, lookupDate: "2026-12-22" });
    expect(bank).toEqual({ ok: true, value: { amount: 60275, currency: "INR", rate: 60.275, rateSource: "ecb", rateDate: "2026-12-22", aud: 1000 } });
    const typed = readLine("cost", { amount: "58200", currency: "INR", rate: "58.2", rateSource: "ecb" }, { required: false, signed: false, lookupRate: 60.275 });
    expect(typed.ok && typed.value).toMatchObject({ rate: 58.2, rateSource: "typed", aud: 1000 });
    expect(readLine("cost", { amount: "100", currency: "LKR" }, { required: false, signed: false })).toEqual({ ok: false, error: "Type the exchange rate for LKR: how many LKR make 1 AUD." });
  });
  it("works out profit and the history line", () => {
    const m = {
      revenue: { amount: 15000, currency: "AUD", rate: 1, rateSource: "same" as const, aud: 15000 },
      cost: { amount: 767856, currency: "INR", rate: 58.2, rateSource: "typed" as const, aud: 13193.4 },
      commission: { amount: -250, currency: "AUD", rate: 1, rateSource: "same" as const, aud: -250 },
    };
    expect(profitAud(m)).toBe(1556.6);
    expect(amountLine(m.cost)).toBe("INR 767,856 (AUD 13,193.40 at 58.2)");
    expect(moneyHistory({ ...m, paidTo: "supplier", cost: m.revenue })).toBe("Trip money: the customer paid the supplier directly AUD 15,000, commission AUD -250. Profit AUD -250.");
    expect(moneyHistory(m)).toBe("Trip money: revenue AUD 15,000, supplier INR 767,856 (AUD 13,193.40 at 58.2), commission AUD -250. Profit AUD 1,556.60.");
  });
});
