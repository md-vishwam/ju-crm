import { describe, expect, it } from "vitest";
import { handoverLine, isMine, type Member, ownerLabel, sortTasks, taskBucket, taskDueText, taskLine } from "./team-rules";

const team: Member[] = [
  { _id: "a".repeat(24), name: "Pathik", status: "active" },
  { _id: "b".repeat(24), name: "Maulik", status: "active" },
  { _id: "c".repeat(24), name: "Apurva", status: "invited" },
];
const [pathik, maulik, apurva] = team;

describe("who looks after an inquiry", () => {
  it("is theirs, or nobody's when the person is not on the team any more", () => {
    expect(ownerLabel({ ownerId: pathik._id }, team)).toBe("Pathik");
    expect(ownerLabel({ ownerId: apurva._id }, team)).toBe("Apurva (not signed in yet)");
    expect(ownerLabel({}, team)).toBe("Nobody yet");
    expect(ownerLabel({ ownerId: "d".repeat(24) }, team)).toBe("Nobody yet");
  });
  it("shows on your own Follow-ups when it is yours or nobody's", () => {
    expect(isMine({ ownerId: maulik._id }, maulik._id, team)).toBe(true);
    expect(isMine({ ownerId: pathik._id }, maulik._id, team)).toBe(false);
    expect(isMine({}, maulik._id, team)).toBe(true);
    expect(isMine({ ownerId: "d".repeat(24) }, maulik._id, team)).toBe(true);
  });
});

describe("handover lines", () => {
  it("say who gave it to whom, with the note", () => {
    expect(handoverLine({ from: "Pathik", to: "Maulik", self: false, note: "Quote v2 sent." })).toBe("Handed over from Pathik to Maulik. Quote v2 sent.");
    expect(handoverLine({ from: "Pathik", to: "Maulik", self: true })).toBe("Maulik took this over from Pathik.");
    expect(handoverLine({ to: "Maulik", self: false })).toBe("Given to Maulik.");
    expect(handoverLine({ to: "Maulik", self: true })).toBe("Maulik took this on.");
  });
});

describe("tasks", () => {
  const today = "2026-12-21";
  it("say when they are due", () => {
    expect(taskDueText({ dueOn: "2026-12-18" }, today)).toBe("3 days late");
    expect(taskDueText({ dueOn: "2026-12-20" }, today)).toBe("1 day late");
    expect(taskDueText({ dueOn: today }, today)).toBe("Due today");
    expect(taskDueText({ dueOn: "2026-12-22" }, today)).toBe("Due tomorrow");
    expect(taskDueText({ dueOn: "2026-12-25" }, today)).toBe("Due Fri, 25 Dec 2026");
    expect(taskDueText({}, today)).toBe("");
    expect(taskBucket({ dueOn: "2026-12-20" }, today)).toBe("overdue");
  });
  it("sort late first, then today, then by day, then those with no day", () => {
    const at = (n: number) => new Date(Date.UTC(2026, 11, n));
    const sorted = sortTasks(
      [
        { id: "none-new", createdAt: at(20) },
        { id: "later", dueOn: "2026-12-30", createdAt: at(1) },
        { id: "today", dueOn: today, createdAt: at(1) },
        { id: "late", dueOn: "2026-12-19", createdAt: at(1) },
        { id: "none-old", createdAt: at(2) },
        { id: "sooner", dueOn: "2026-12-24", createdAt: at(1) },
      ],
      today,
    );
    expect(sorted.map((t) => t.id)).toEqual(["late", "today", "sooner", "later", "none-old", "none-new"]);
  });
  it("read in the history with the day", () => {
    expect(taskLine({ forName: "Maulik", text: "Ask for the Munnar hotels", dueOn: "2026-12-24" })).toBe("Task for Maulik: Ask for the Munnar hotels (by Thu, 24 Dec 2026).");
    expect(taskLine({ forName: "Pathik", text: "Call them back." })).toBe("Task for Pathik: Call them back.");
  });
});
