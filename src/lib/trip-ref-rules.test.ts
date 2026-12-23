import { describe, expect, it } from "vitest";
import { readSupplierRef, tripNoFormat } from "./trip-ref-rules";

describe("trip references", () => {
  it("numbers trips by the year they were booked", () => {
    expect(tripNoFormat(2026, 1)).toBe("JU-2026-001");
    expect(tripNoFormat(2027, 42)).toBe("JU-2027-042");
    expect(tripNoFormat(2027, 1234)).toBe("JU-2027-1234");
  });
  it("tidies the supplier's reference, and blank is none", () => {
    expect(readSupplierRef("  TD  4471 ")).toBe("TD 4471");
    expect(readSupplierRef("   ")).toBeUndefined();
    expect(() => readSupplierRef("x".repeat(61))).toThrow("under 60");
  });
});
