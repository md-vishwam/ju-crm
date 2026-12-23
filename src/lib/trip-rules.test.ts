import { describe, expect, it } from "vitest";
import { changedTripFields, isLive, tripStatus, tripWhen } from "./trip-rules";

const trip = { dateFrom: "2026-12-26", dateTo: "2027-01-12" };

describe("a trip's status follows its dates", () => {
  it("is In progress until the day it starts", () => {
    expect(tripStatus(trip, "2026-12-23")).toBe("in_progress");
    expect(tripStatus(trip, "2026-12-25")).toBe("in_progress");
    expect(tripWhen(trip, "2026-12-23")).toBe("Leaves in 3 days");
    expect(tripWhen(trip, "2026-12-25")).toBe("Leaves tomorrow");
  });
  it("is In transit from the day it starts to the day it ends", () => {
    expect(tripStatus(trip, "2026-12-26")).toBe("in_transit");
    expect(tripStatus(trip, "2027-01-12")).toBe("in_transit");
    expect(tripWhen(trip, "2027-01-07")).toBe("Back in 5 days");
    expect(tripWhen(trip, "2027-01-12")).toBe("Back today");
  });
  it("is Travelled from the day after it ends", () => {
    expect(tripStatus(trip, "2027-01-13")).toBe("travelled");
    expect(tripWhen(trip, "2027-02-01")).toBe("Came back 12 Jan 2027");
    expect(isLive(trip, "2027-01-12")).toBe(true);
    expect(isLive(trip, "2027-01-13")).toBe(false);
  });
  it("is Cancelled whatever the dates once it is called off", () => {
    const off = { ...trip, cancelled: { reason: "Visa refused", at: new Date("2026-12-24T03:00:00Z"), by: "x", byName: "X" } };
    expect(tripStatus(off, "2026-12-23")).toBe("cancelled");
    expect(tripStatus(off, "2027-01-01")).toBe("cancelled");
    expect(tripWhen(off, "2027-01-01")).toBe("Cancelled 24 Dec 2026");
    expect(isLive(off, "2026-12-23")).toBe(false);
  });
});

describe("what changed on a trip", () => {
  it("names the groups that differ", () => {
    expect(changedTripFields({ destinations: "Goa", dateFrom: "2027-01-01", travellerIds: ["a"] }, { destinations: "Goa", dateFrom: "2027-01-02", travellerIds: ["a", "b"] })).toEqual(["dates", "travellers"]);
    expect(changedTripFields({ notes: "x" }, { notes: "x" })).toEqual([]);
  });
});
