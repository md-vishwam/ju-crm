import { describe, expect, it } from "vitest";
import { normaliseEmail, normalisePhone, whatsappLink } from "./contact";

describe("normalisePhone", () => {
  it("reads an Australian mobile however it is typed", () => {
    for (const raw of ["0491 570 006", "0491570006", "+61 491 570 006", "61491570006", "(+61) 491-570-006", "0011 61 491 570 006"]) {
      expect(normalisePhone(raw), raw).toEqual({ key: "61491570006", display: "+61 491 570 006" });
    }
  });
  it("reads an Australian landline", () => {
    expect(normalisePhone("(02) 5550 1234")).toEqual({ key: "61255501234", display: "+61 2 5550 1234" });
  });
  it("keeps an overseas number with its country code", () => {
    expect(normalisePhone("+91 98765 43210")).toEqual({ key: "919876543210", display: "+919876543210" });
    expect(normalisePhone("0091 98765 43210")?.key).toBe("919876543210");
  });
  it("keeps a number with no country code as typed, since the country can't be told", () => {
    expect(normalisePhone("98765 43210")).toEqual({ key: "9876543210", display: "98765 43210" });
  });
  it("refuses what is not a phone number", () => {
    expect(normalisePhone("")).toBeNull();
    expect(normalisePhone("call me")).toBeNull();
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("1234567890123456")).toBeNull();
  });
});

describe("whatsappLink", () => {
  it("links only when the country code is known", () => {
    expect(whatsappLink(normalisePhone("0491 570 006")!)).toBe("https://wa.me/61491570006");
    expect(whatsappLink(normalisePhone("98765 43210")!)).toBeNull();
  });
});

describe("normaliseEmail", () => {
  it("trims and lower-cases", () => {
    expect(normaliseEmail("  Asha.Patel@Example.COM ")).toBe("asha.patel@example.com");
  });
});
