import { describe, expect, it } from "vitest";
import { customerWord, firstName, linkLastDay, linkState, whatsappMessage } from "./link-rules";

describe("linkLastDay", () => {
  it("is 30 days after the day it was sent", () => {
    expect(linkLastDay("2026-12-20")).toBe("2027-01-19");
    expect(linkLastDay("2027-02-01")).toBe("2027-03-03");
  });
});

describe("linkState", () => {
  const sent = { status: "sent" as const, sentOn: "2026-12-20", linkSalt: "abc" };
  it("is open while the version waits for the customer, up to and including its last day", () => {
    expect(linkState(sent, "2026-12-20")).toBe("open");
    expect(linkState(sent, "2027-01-19")).toBe("open");
  });
  it("is gone the day after its last day, whatever happened to the version", () => {
    expect(linkState(sent, "2027-01-20")).toBe("gone");
    expect(linkState({ ...sent, status: "accepted" }, "2027-01-20")).toBe("gone");
  });
  it("says what happened once the customer has answered or the version was replaced", () => {
    expect(linkState({ ...sent, status: "accepted" }, "2026-12-25")).toBe("accepted");
    expect(linkState({ ...sent, status: "changes" }, "2026-12-25")).toBe("changes");
    expect(linkState({ ...sent, status: "replaced" }, "2026-12-25")).toBe("replaced");
  });
  it("is gone for a version that was never sent or was discarded", () => {
    expect(linkState({ status: "draft" }, "2026-12-20")).toBe("gone");
    expect(linkState({ status: "draft", linkSalt: "abc" }, "2026-12-20")).toBe("gone");
    expect(linkState({ status: "discarded", sentOn: "2026-12-20", linkSalt: "abc" }, "2026-12-20")).toBe("gone");
    // Sent before links existed: no link was ever made for it.
    expect(linkState({ status: "sent", sentOn: "2026-12-20" }, "2026-12-20")).toBe("gone");
  });
});

describe("words for the customer", () => {
  it("calls the version what the customer would", () => {
    expect(customerWord("quote")).toBe("quote");
    expect(customerWord("itinerary")).toBe("itinerary");
    const msg = whatsappMessage({ firstName: "Priya", word: "itinerary", title: "Kerala, 12 nights", url: "https://customers.example/c/1/abc", lastDay: "23 Jan 2027" });
    expect(msg.startsWith("Hi Priya, your itinerary from Journeys Unlimited for Kerala, 12 nights is ready to look at:\nhttps://customers.example/c/1/abc\n")).toBe(true);
    expect(msg).toContain("works until 23 Jan 2027");
    expect(whatsappMessage({ firstName: "", word: "quote", title: "x", url: "u", lastDay: "d" }).startsWith("Hi there, your quote")).toBe(true);
  });
  it("greets by first name, but not by a title alone", () => {
    expect(firstName("Priya Sharma")).toBe("Priya");
    expect(firstName("  Neal Arun Sanghvi ")).toBe("Neal");
    expect(firstName("Mr. Neal Sanghvi")).toBe("Mr. Neal Sanghvi");
    expect(firstName("Dr Asha Rao")).toBe("Dr Asha Rao");
    expect(firstName("Priya")).toBe("Priya");
  });
});
