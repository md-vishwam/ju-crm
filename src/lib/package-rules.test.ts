import { describe, expect, it } from "vitest";
import { contentsText, nightsText, placeWords, sharesPlace, sortForInquiry, tidyDays } from "./package-rules";

describe("matching packages to an inquiry", () => {
  it("picks the place names out of a line", () => {
    expect(placeWords("Kerala & Goa (7 nights) with the family")).toEqual(["kerala", "goa", "nights", "family"]);
    expect(placeWords("Sri Lanka and Bali")).toEqual(["sri", "lanka", "bali"]);
  });
  it("matches when a place is shared, whatever the case", () => {
    expect(sharesPlace("Kerala Backwaters", "kerala and goa")).toBe(true);
    expect(sharesPlace("Bali Beaches", "Kerala and Goa")).toBe(false);
    expect(sharesPlace("Golden Triangle and Varanasi", "Delhi")).toBe(false);
  });
  it("does not match on small words", () => {
    expect(sharesPlace("Tour of the south", "The big trip")).toBe(false);
  });
  it("puts matching packages first, then the rest, each by name", () => {
    const list = [{ name: "Bali Beaches", destinations: "Bali" }, { name: "Munnar Hills", destinations: "Kerala" }, { name: "Alleppey Houseboat", destinations: "Kerala" }];
    expect(sortForInquiry(list, "Kerala in January").map((r) => `${r.pkg.name}:${r.match}`)).toEqual(["Alleppey Houseboat:true", "Munnar Hills:true", "Bali Beaches:false"]);
  });
});

describe("package contents", () => {
  it("drops empty days and keeps the order", () => {
    expect(tidyDays(["Arrive", "", " ", "Depart"], ["Fly in to Kochi.", "A free day.", "", ""])).toEqual([{ title: "Arrive", text: "Fly in to Kochi." }, { text: "A free day." }, { title: "Depart", text: "" }]);
    expect(tidyDays([], [])).toEqual([]);
  });
  it("describes nights and what is in a package", () => {
    const kind = () => "PDF";
    expect(nightsText(7)).toBe("7 nights");
    expect(nightsText(1)).toBe("1 night");
    expect(nightsText(undefined)).toBe("");
    expect(contentsText({ days: [{ text: "a" }, { text: "b" }], file: undefined }, kind)).toBe("2 days typed");
    expect(contentsText({ days: [{ text: "a" }], file: { key: "k", name: "n.pdf", type: "application/pdf", size: 1, uploadedAt: new Date(), uploadedBy: "u" } }, kind)).toBe("1 day typed, PDF");
    expect(contentsText({ days: [] }, kind)).toBe("Nothing in it yet");
  });
});
