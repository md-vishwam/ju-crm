import { describe, expect, it } from "vitest";
import { costInQuoteCurrency, costLine, margin, money, optionLine, optionTotal, readPrices, suggestedPerPerson, typedNumber, type RawOption } from "./quote-rules";

describe("working out a price", () => {
  it("turns the supplier's amount into the quote's currency", () => {
    expect(costInQuoteCurrency({ cost: 582_000, costCurrency: "INR", rate: 58.2 }, "AUD")).toBeCloseTo(10_000, 6);
    expect(costInQuoteCurrency({ cost: 767_856, costCurrency: "INR" }, "INR")).toBe(767_856);
    expect(costInQuoteCurrency({ cost: 767_856, costCurrency: "INR" }, "AUD")).toBeNull();
    expect(costInQuoteCurrency({}, "AUD")).toBeNull();
  });
  it("suggests a price per person: cost plus markup, shared out, rounded up to a whole unit", () => {
    // INR 582,000 at 58.2 is AUD 10,000. Plus 12% is 11,200. Between 4 people: 2,800 each.
    expect(suggestedPerPerson({ cost: 582_000, costCurrency: "INR", rate: 58.2, people: 4 }, "AUD", 12)).toBe(2800);
    // Plus 10% is 11,000; between 3 is 3,666.67, rounded up.
    expect(suggestedPerPerson({ cost: 582_000, costCurrency: "INR", rate: 58.2, people: 3 }, "AUD", 10)).toBe(3667);
    // No markup set: the cost itself, shared out.
    expect(suggestedPerPerson({ cost: 10_000, costCurrency: "AUD", people: 4 }, "AUD", undefined)).toBe(2500);
  });
  it("suggests nothing until there is enough to go on", () => {
    expect(suggestedPerPerson({ cost: 582_000, costCurrency: "INR", people: 4 }, "AUD", 12)).toBeNull();
    expect(suggestedPerPerson({ cost: 582_000, costCurrency: "INR", rate: 58.2 }, "AUD", 12)).toBeNull();
    expect(suggestedPerPerson({ people: 4 }, "AUD", 12)).toBeNull();
  });
  it("shows the margin a typed price ends up with", () => {
    const o = { id: "a", name: "Option 2", people: 4, perPerson: 3685, cost: 767_856, costCurrency: "INR", rate: 58.2 };
    expect(optionTotal(o)).toBe(14_740);
    const m = margin(o, "AUD")!;
    expect(Math.round(m.amount)).toBe(1547); // 14,740 less 13,193.40
    expect(m.pct).toBe(11.7);
    expect(margin({ id: "a", name: "x", people: 2, perPerson: 100 }, "AUD")).toBeNull();
  });
});

describe("the lines shown under a quote", () => {
  it("money", () => {
    expect(money(3685, "AUD")).toBe("AUD 3,685");
    expect(money(767856, "INR")).toBe("INR 767,856");
    expect(money(3685.5, "AUD")).toBe("AUD 3,685.50");
  });
  it("what the customer is offered", () => {
    expect(optionLine({ perPerson: 3685, people: 4 }, "AUD")).toBe("AUD 3,685 per person, AUD 14,740 for 4 people");
    expect(optionLine({ perPerson: 2100, people: 1 }, "AUD")).toBe("AUD 2,100 for 1 person");
  });
  it("the staff line with the supplier's amount and the margin", () => {
    expect(costLine({ id: "a", name: "Option 2", people: 4, perPerson: 3685, cost: 767_856, costCurrency: "INR", rate: 58.2 }, "AUD")).toBe("Supplier INR 767,856 at 1 AUD = 58.2 INR is AUD 13,193. Margin AUD 1,547 (11.7%).");
    expect(costLine({ id: "a", name: "x", people: 4, perPerson: 220_000, cost: 767_856, costCurrency: "INR" }, "INR")).toBe("Supplier INR 767,856. Margin INR 112,144 (14.6%).");
    expect(costLine({ id: "a", name: "x", people: 4, perPerson: 3685 }, "AUD")).toBeNull();
  });
});

describe("typedNumber", () => {
  it("reads numbers the way people type them", () => {
    expect(typedNumber("3,685")).toBe(3685);
    expect(typedNumber(" 767 856 ")).toBe(767856);
    expect(typedNumber("58.2")).toBe(58.2);
    expect(typedNumber("")).toBeUndefined();
    expect(typedNumber("  ")).toBeUndefined();
  });
  it("anything else is not a number", () => {
    for (const bad of ["abc", "12%", "-5", "1.2.3", "$100", "1e5"]) expect(typedNumber(bad), bad).toBeNaN();
  });
});

describe("readPrices", () => {
  const row = (over: Partial<RawOption> = {}): RawOption => ({ name: "Option 1", people: "4", perPerson: "3,043", cost: "", costCurrency: "", rate: "", ...over });
  const empty: RawOption = { name: "", people: "", perPerson: "", cost: "", costCurrency: "INR", rate: "" };
  const read = (options: RawOption[], top: { currency?: string; markupPct?: string } = {}) => readPrices({ currency: "aud", markupPct: "", ...top, options });
  const error = (r: ReturnType<typeof readPrices>) => (r.ok ? "(accepted)" : r.error);

  it("accepts a simple quote and tidies it", () => {
    const r = read([row()], { markupPct: "12.5" });
    expect(r).toEqual({ ok: true, data: { currency: "AUD", markupPct: 12.5, options: [{ name: "Option 1", people: 4, perPerson: 3043 }] } });
  });
  it("accepts two options with the supplier's amounts", () => {
    const r = read([row({ cost: "634,000", costCurrency: "inr", rate: "58.2" }), row({ name: "Option 2", perPerson: "3685", cost: "767,856", costCurrency: "INR", rate: "58.2" })]);
    expect(r.ok && r.data.options).toEqual([
      { name: "Option 1", people: 4, perPerson: 3043, cost: 634000, costCurrency: "INR", rate: 58.2 },
      { name: "Option 2", people: 4, perPerson: 3685, cost: 767856, costCurrency: "INR", rate: 58.2 },
    ]);
  });
  it("needs no exchange rate when the supplier is paid in the quote's currency, and ignores one that was typed", () => {
    const r = read([row({ perPerson: "220000", cost: "767856", costCurrency: "INR", rate: "58.2" })], { currency: "INR" });
    expect(r.ok && r.data.options[0]).toEqual({ name: "Option 1", people: 4, perPerson: 220000, cost: 767856, costCurrency: "INR" });
  });
  it("ignores rows left completely empty", () => {
    const r = read([row(), empty]);
    expect(r.ok && r.data.options.length).toBe(1);
  });
  it("says what is wrong, naming the option", () => {
    expect(error(read([empty]))).toBe("Add at least one option with a price.");
    expect(error(read([row({ name: " " })]))).toBe("The option needs a name.");
    expect(error(read([row(), row({ name: "Option 2", people: "" })]))).toBe("Option 2 needs the number of people it is priced for.");
    expect(error(read([row(), row({ name: "Option 2", people: "2.5" })]))).toBe("Option 2 needs the number of people it is priced for.");
    expect(error(read([row({ perPerson: "" })]))).toBe("The option needs a price per person.");
    expect(error(read([row({ perPerson: "0" })]))).toBe("The option needs a price per person.");
    expect(error(read([row({ perPerson: "about 3000" })]))).toBe("The option needs a price per person.");
    expect(error(read([row(), row({ name: "option 1" })]))).toBe('Two options are both called "option 1". Give each its own name.');
    expect(error(read([row({ cost: "767856", costCurrency: "" })]))).toBe("Say which currency the supplier's amount for the option is in (a three-letter code, like INR).");
    expect(error(read([row({ cost: "767856", costCurrency: "INR" })]))).toBe("The option needs the exchange rate: how many INR for 1 AUD.");
    expect(error(read([row({ cost: "lots", costCurrency: "INR" })]))).toBe("The supplier's amount for the option is not a number.");
    expect(error(read([row()], { currency: "dollars" }))).toBe("The currency is a three-letter code, like AUD or INR.");
    expect(error(read([row()], { markupPct: "ten" }))).toBe("The markup is a percentage, like 12 or 12.5.");
    expect(error(read(Array.from({ length: 7 }, (_, i) => row({ name: `Option ${i + 1}` }))))).toBe("A quote can have up to 6 options.");
  });
});
