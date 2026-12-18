import { describe, expect, it } from "vitest";
import { safeFileName, sniffFileType } from "./file-types";

describe("sniffFileType", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  it("knows PDFs and photos by their first bytes", () => {
    expect(sniffFileType(new TextEncoder().encode("%PDF-1.7\n..."))).toBe("application/pdf");
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffFileType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });
  it("refuses anything else, whatever it is called", () => {
    expect(sniffFileType(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffFileType(new TextEncoder().encode("MZ\u0090\u0000"))).toBeNull();
    expect(sniffFileType(new Uint8Array([]))).toBeNull();
  });
});

describe("safeFileName", () => {
  it("keeps a readable name and sets the extension from the real type", () => {
    expect(safeFileName("Kerala Itinerary (2027).PDF", "application/pdf")).toBe("Kerala-Itinerary-2027.pdf");
    expect(safeFileName("../../etc/passwd", "image/png")).toBe("etc-passwd.png");
    expect(safeFileName("quote.exe", "image/jpeg")).toBe("quote.jpg");
    expect(safeFileName("…", "application/pdf")).toBe("document.pdf");
  });
});
