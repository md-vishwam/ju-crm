import { describe, expect, it } from "vitest";
import { parseStaff } from "./seed-staff";

describe("parseStaff", () => {
  it("reads names and emails, and lower-cases the email", () => {
    expect(parseStaff("Pathik Shah <Pathik@Example.com>, Maulik <m@example.com>")).toEqual([
      { name: "Pathik Shah", email: "pathik@example.com" },
      { name: "Maulik", email: "m@example.com" },
    ]);
  });
  it("is empty when nothing is set", () => {
    expect(parseStaff("")).toEqual([]);
    expect(parseStaff(" , ")).toEqual([]);
  });
  it("says what is wrong when a person can't be read", () => {
    expect(() => parseStaff("pathik@example.com")).toThrow(/Name <email>/);
    expect(() => parseStaff("<pathik@example.com>")).toThrow(/Name <email>/);
  });
});
