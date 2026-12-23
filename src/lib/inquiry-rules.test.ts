import { describe, expect, it } from "vitest";
import {
  addDays, ageNow, budgetText, changedFields, datesText, daysBetween, daysInStage, FIRST_OPEN, followUpBucket, followUpText, formatDay, isDay, isOpen, nights, OPEN_STAGES, partyText, STAGE, STAGES, sydneyDay, WAITING_ON, WORKING_STAGES,
} from "./inquiry-rules";

describe("stages", () => {
  it("every stage has a label and says whose move it is", () => {
    for (const s of STAGES) {
      expect(STAGE[s].label).toBeTruthy();
      expect(s in WAITING_ON).toBe(true);
    }
  });
  it("won and lost are closed; everything else is open", () => {
    expect(isOpen("won")).toBe(false);
    expect(isOpen("lost")).toBe(false);
    expect(OPEN_STAGES).toEqual(["new", "in_discussion", "packages_sent", "with_supplier", "with_customer", "itinerary_agreed", "quote_requested", "quote_sent", "quote_accepted"]);
  });
  it("New is its own tab; the Open tab holds every working status, each kept as it is", () => {
    expect(WORKING_STAGES).toEqual(["in_discussion", "packages_sent", "with_supplier", "with_customer", "itinerary_agreed", "quote_requested", "quote_sent", "quote_accepted"]);
    expect(WORKING_STAGES).not.toContain("new");
    expect(FIRST_OPEN).toBe("in_discussion");
    expect(WAITING_ON.quote_accepted).toBe("us");
  });
  it("closed stages wait on nobody", () => {
    expect(WAITING_ON.won).toBeNull();
    expect(WAITING_ON.lost).toBeNull();
  });
});

describe("days", () => {
  it("uses the Sydney calendar, not UTC", () => {
    // 10pm UTC on the 18th is already the 19th in Sydney (UTC+11 in December).
    expect(sydneyDay(new Date("2026-12-18T22:00:00Z"))).toBe("2026-12-19");
    // 1pm UTC in June (UTC+10) is still the same day.
    expect(sydneyDay(new Date("2026-06-10T13:00:00Z"))).toBe("2026-06-10");
  });
  it("adds and counts days across months, years and daylight saving", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-10-03", "2026-10-05")).toBe(2); // daylight saving starts on the 4th
    expect(daysBetween("2026-12-21", "2026-12-19")).toBe(-2);
  });
  it("knows a real day from a made-up one", () => {
    expect(isDay("2026-12-21")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("21/12/2026")).toBe(false);
  });
  it("formats a day the Australian way", () => {
    expect(formatDay("2026-12-21")).toBe("21 Dec 2026");
  });
  it("counts days in a stage by the Sydney calendar", () => {
    // Entered late on the 18th Sydney time; early on the 19th is one day later, though only hours have passed.
    expect(daysInStage(new Date("2026-12-18T12:30:00Z"), new Date("2026-12-18T14:00:00Z"))).toBe(1);
    expect(daysInStage(new Date("2026-12-18T01:00:00Z"), new Date("2026-12-18T05:00:00Z"))).toBe(0);
  });
});

describe("follow-ups", () => {
  const today = "2026-12-19";
  it("sorts a follow-up day into overdue, today, later or none", () => {
    expect(followUpBucket("2026-12-18", today)).toBe("overdue");
    expect(followUpBucket("2026-12-19", today)).toBe("today");
    expect(followUpBucket("2026-12-20", today)).toBe("later");
    expect(followUpBucket(undefined, today)).toBe("none");
  });
  it("says it in plain words", () => {
    expect(followUpText("2026-12-16", today)).toBe("3 days overdue");
    expect(followUpText("2026-12-18", today)).toBe("1 day overdue");
    expect(followUpText("2026-12-19", today)).toBe("Today");
    expect(followUpText("2026-12-20", today)).toBe("Tomorrow");
    expect(followUpText("2026-12-24", today)).toBe("In 5 days");
  });
});

describe("short descriptions", () => {
  it("describes dates, nights, the party and the budget, and says when they are not known", () => {
    expect(datesText({ dateFrom: "2027-01-10", dateTo: "2027-01-24" })).toBe("10 Jan 2027 to 24 Jan 2027");
    expect(datesText({ dateFrom: "2027-01-10", datesNote: "flexible" })).toBe("From 10 Jan 2027 · flexible");
    expect(datesText({})).toBe("Not known yet");
    expect(nights({ dateFrom: "2027-01-10", dateTo: "2027-01-24" })).toBe(14);
    expect(nights({ dateFrom: "2027-01-10" })).toBeUndefined();
    expect(partyText({ adults: 2, children: 1 })).toBe("2 adults, 1 child");
    expect(partyText({ adults: 1 })).toBe("1 adult");
    expect(partyText({})).toBe("Not known yet");
    expect(budgetText({ budget: { amount: 12000, per: "total" } })).toBe("$12,000 in total");
    expect(budgetText({ budget: { amount: 3500, per: "person" } })).toBe("$3,500 per person");
    expect(budgetText({})).toBe("Not known yet");
  });
  it("moves a traveller's age on with the years", () => {
    expect(ageNow({ age: 7, ageNotedOn: "2026-12-19" }, "2026-12-19")).toBe(7);
    expect(ageNow({ age: 7, ageNotedOn: "2026-12-19" }, "2027-12-18")).toBe(7);
    expect(ageNow({ age: 7, ageNotedOn: "2026-12-19" }, "2028-01-05")).toBe(8);
    expect(ageNow({ age: 7 }, "2030-01-01")).toBe(7);
    expect(ageNow({}, "2030-01-01")).toBeUndefined();
  });
  it("names what changed in an edit", () => {
    const before = { destinations: "Kerala", dateFrom: "2027-01-10", adults: 2, travellerIds: [], budget: { amount: 5000, per: "total" as const } };
    expect(changedFields(before, { ...before })).toEqual([]);
    expect(changedFields(before, { ...before, dateFrom: "2027-01-12", budget: { amount: 6000, per: "total" } })).toEqual(["dates", "budget"]);
    expect(changedFields(before, { ...before, travellerIds: ["a"] })).toEqual(["travellers"]);
  });
});
