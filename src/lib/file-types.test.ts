import { describe, expect, it } from "vitest";
import { fileSizeText, opensInBrowser, safeFileName, sniffFileType } from "./file-types";

describe("sniffFileType", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  it("knows PDFs and photos by their first bytes", () => {
    expect(sniffFileType(new TextEncoder().encode("%PDF-1.7\n..."))).toBe("application/pdf");
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffFileType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });
  it("knows a Word file, and refuses other zips", () => {
    const zip = (inside: string) => new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode(`....[Content_Types].xml....${inside}....`)]);
    expect(sniffFileType(zip("word/document.xml"))).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(sniffFileType(zip("xl/workbook.xml"))).toBeNull();
    expect(sniffFileType(zip("evil.exe"))).toBeNull();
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
    expect(safeFileName("Kerala.pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("Kerala.docx");
  });
  it("opens PDFs and pictures in the browser and downloads Word files", () => {
    expect(opensInBrowser("application/pdf")).toBe(true);
    expect(opensInBrowser("image/png")).toBe(true);
    expect(opensInBrowser("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(false);
  });
  it("says a file size in plain units", () => {
    expect(fileSizeText(500)).toBe("1 KB");
    expect(fileSizeText(350_000)).toBe("342 KB");
    expect(fileSizeText(2_600_000)).toBe("2.5 MB");
  });
});
