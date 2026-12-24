import { describe, expect, it } from "vitest";
import { dayProblem, requestLine, stageOnAccepted, stageOnRequest, stageOnSent, usualKind, usualPurpose, versionLine, versionName, waitingOn } from "./round-rules";

describe("waitingOn", () => {
  it("follows the stage when nothing has been recorded", () => {
    expect(waitingOn({ stage: "new" })).toBe("us");
    expect(waitingOn({ stage: "packages_sent" })).toBe("customer");
    expect(waitingOn({ stage: "with_supplier" })).toBe("supplier");
    expect(waitingOn({ stage: "with_customer" })).toBe("customer");
    expect(waitingOn({ stage: "itinerary_agreed" })).toBe("us");
    expect(waitingOn({ stage: "quote_requested" })).toBe("supplier");
    expect(waitingOn({ stage: "quote_sent" })).toBe("customer");
    expect(waitingOn({ stage: "quote_accepted" })).toBe("us");
    expect(waitingOn({ stage: "won" })).toBeNull();
    expect(waitingOn({ stage: "lost" })).toBeNull();
  });
  it("is our move once every supplier asked has answered", () => {
    expect(waitingOn({ stage: "with_supplier", openRequests: 2 })).toBe("supplier");
    expect(waitingOn({ stage: "with_supplier", openRequests: 0 })).toBe("us");
    expect(waitingOn({ stage: "quote_requested", openRequests: 0 })).toBe("us");
  });
  it("is our move once the customer has answered every version sent", () => {
    expect(waitingOn({ stage: "with_customer", openVersions: 1 })).toBe("customer");
    expect(waitingOn({ stage: "with_customer", openVersions: 0 })).toBe("us");
    expect(waitingOn({ stage: "quote_sent", openVersions: 0 })).toBe("us");
  });
  it("packages sent still waits on the customer whatever the versions say", () => {
    expect(waitingOn({ stage: "packages_sent", openVersions: 0, openRequests: 0 })).toBe("customer");
  });
  it("counts for the other side don't matter", () => {
    expect(waitingOn({ stage: "with_supplier", openRequests: 1, openVersions: 0 })).toBe("supplier");
    expect(waitingOn({ stage: "with_customer", openRequests: 0, openVersions: 1 })).toBe("customer");
    expect(waitingOn({ stage: "new", openRequests: 3, openVersions: 3 })).toBe("us");
  });
});

describe("where each step moves the inquiry", () => {
  it("asking a supplier", () => {
    expect(stageOnRequest("itinerary")).toBe("with_supplier");
    expect(stageOnRequest("price")).toBe("quote_requested");
  });
  it("sending a version", () => {
    expect(stageOnSent("itinerary")).toBe("with_customer");
    expect(stageOnSent("quote")).toBe("quote_sent");
  });
  it("the customer saying yes", () => {
    expect(stageOnAccepted("itinerary")).toBe("itinerary_agreed");
    // An accepted quote does not make a trip: the inquiry stays open until the trip is started.
    expect(stageOnAccepted("quote")).toBe("quote_accepted");
  });
  it("offers a price and a quote once the itinerary is agreed", () => {
    expect(usualPurpose("new")).toBe("itinerary");
    expect(usualPurpose("with_customer")).toBe("itinerary");
    expect(usualPurpose("itinerary_agreed")).toBe("price");
    expect(usualKind("packages_sent")).toBe("itinerary");
    expect(usualKind("quote_requested")).toBe("quote");
    expect(usualKind("quote_sent")).toBe("quote");
  });
});

describe("dayProblem", () => {
  const today = "2026-12-19";
  it("accepts today and earlier days", () => {
    expect(dayProblem("The day it was sent", "2026-12-19", today)).toBeNull();
    expect(dayProblem("The day it was sent", "2026-12-01", today)).toBeNull();
  });
  it("refuses a day that is not real or is in the future", () => {
    expect(dayProblem("The day it was sent", "2026-02-30", today)).toBe("The day it was sent is not a real date.");
    expect(dayProblem("The day it was sent", "", today)).toBe("The day it was sent is not a real date.");
    expect(dayProblem("The day it was sent", "2026-12-20", today)).toBe("The day it was sent can't be in the future.");
  });
  it("refuses an answer dated before the thing it answers", () => {
    const sent = { day: "2026-12-10", label: "the day it was sent" };
    expect(dayProblem("The day it came back", "2026-12-10", today, sent)).toBeNull();
    expect(dayProblem("The day it came back", "2026-12-09", today, sent)).toBe("The day it came back can't be before the day it was sent (10 Dec 2026).");
  });
});

describe("the lines under each request and version", () => {
  const today = "2026-12-19";
  it("a request", () => {
    expect(requestLine({ status: "open", sentOn: "2026-12-19" }, today)).toBe("Sent 19 Dec 2026 · waiting since today");
    expect(requestLine({ status: "open", sentOn: "2026-12-16" }, today)).toBe("Sent 16 Dec 2026 · waiting 3 days");
    expect(requestLine({ status: "answered", sentOn: "2026-12-16", backOn: "2026-12-18" }, today)).toBe("Sent 16 Dec 2026 · answered 18 Dec 2026 (2 days)");
    expect(requestLine({ status: "answered", sentOn: "2026-12-16", backOn: "2026-12-16" }, today)).toBe("Sent 16 Dec 2026 · answered 16 Dec 2026 (same day)");
    expect(requestLine({ status: "answered", sentOn: "2026-12-18", backOn: "2026-12-18", unasked: true }, today)).toBe("Received 18 Dec 2026 · recorded with a version, not asked for here");
    expect(requestLine({ status: "cancelled", sentOn: "2026-12-16" }, today)).toBe("Sent 16 Dec 2026 · cancelled");
  });
  it("a version", () => {
    expect(versionName({ no: 2, kind: "quote" })).toBe("Quote v2");
    expect(versionName({ no: 1, kind: "itinerary" })).toBe("Itinerary v1");
    expect(versionLine({ status: "draft" }, today)).toBe("Not sent yet");
    expect(versionLine({ status: "sent", sentOn: "2026-12-18" }, today)).toBe("Sent 18 Dec 2026 · waiting 1 day");
    expect(versionLine({ status: "accepted", sentOn: "2026-12-15", answeredOn: "2026-12-18" }, today)).toBe("Sent 15 Dec 2026 · accepted 18 Dec 2026");
    expect(versionLine({ status: "changes", sentOn: "2026-12-15", answeredOn: "2026-12-16" }, today)).toBe("Sent 15 Dec 2026 · changes asked 16 Dec 2026");
    expect(versionLine({ status: "replaced", sentOn: "2026-12-15" }, today)).toBe("Sent 15 Dec 2026 · replaced by a newer version before they answered");
    expect(versionLine({ status: "discarded" }, today)).toBe("Discarded before it was sent");
  });
});
