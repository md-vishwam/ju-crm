import { describe, expect, it } from "vitest";
import { fullName, nameParts, splitName } from "./names";

describe("names", () => {
  it("split at the last space, so a two-word first name stays together", () => {
    expect(splitName(" Asha  Patel ")).toEqual(["Asha", "Patel"]);
    expect(splitName("Mary Ann Smith")).toEqual(["Mary Ann", "Smith"]);
    expect(splitName("Asha")).toEqual(["Asha", undefined]);
  });
  it("join first and last, leaving out a missing last name", () => {
    expect(fullName("Asha", "Patel")).toBe("Asha Patel");
    expect(fullName(" Asha ", "")).toBe("Asha");
  });
  it("use the stored parts when there are any", () => {
    expect(nameParts({ name: "Mary Ann Smith", firstName: "Mary Ann", lastName: "Smith" })).toEqual(["Mary Ann", "Smith"]);
    expect(nameParts({ name: "Old Record Name" })).toEqual(["Old Record", "Name"]);
  });
});
