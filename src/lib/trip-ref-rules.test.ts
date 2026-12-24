import { describe, expect, it } from "vitest";
import { readSupplierRef, readTripNo, tripNoFormat } from "./trip-ref-rules";

describe("trip references", () => {
  it("numbers trips by the year they were booked", () => {
    expect(tripNoFormat(2026, 1)).toBe("JU-2026-001");
    expect(tripNoFormat(2027, 42)).toBe("JU-2027-042");
    expect(tripNoFormat(2027, 1234)).toBe("JU-2027-1234");
  });
  it("reads a trip number back into its year and number", () => {
    expect(readTripNo("JU-2026-001")).toEqual({ year: 2026, seq: 1 });
    expect(readTripNo("JU-2027-1234")).toEqual({ year: 2027, seq: 1234 });
    expect(readTripNo("INQ-1001")).toBeNull();
  });
  it("tidies the supplier's reference, and blank is none", () => {
    expect(readSupplierRef("  TD  4471 ")).toBe("TD 4471");
    expect(readSupplierRef("   ")).toBeUndefined();
    expect(() => readSupplierRef("x".repeat(61))).toThrow("under 60");
  });
});
