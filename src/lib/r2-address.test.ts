import { describe, expect, it } from "vitest";
import { errorCode, listUrl, objectUrl, parseBucketUrl, parseList, safeKey } from "./r2-address";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const ADDRESS = { origin: `https://${ACCOUNT}.r2.cloudflarestorage.com`, bucket: "ju-crm-dev" };

describe("parseBucketUrl", () => {
  it("reads the bucket's S3 address as Cloudflare shows it", () => {
    expect(parseBucketUrl(`https://${ACCOUNT}.r2.cloudflarestorage.com/ju-crm-dev`)).toEqual(ADDRESS);
    expect(parseBucketUrl(`  https://${ACCOUNT}.r2.cloudflarestorage.com/ju-crm-dev/  `)).toEqual(ADDRESS);
    expect(parseBucketUrl(`https://${ACCOUNT}.eu.r2.cloudflarestorage.com/ju-crm`)?.bucket).toBe("ju-crm");
  });
  it("is off when the setting is empty", () => {
    expect(parseBucketUrl(undefined)).toBeNull();
    expect(parseBucketUrl("  ")).toBeNull();
  });
  it("refuses an address that is not one bucket on R2", () => {
    expect(parseBucketUrl(`https://${ACCOUNT}.r2.cloudflarestorage.com`)).toBeNull();
    expect(parseBucketUrl(`https://${ACCOUNT}.r2.cloudflarestorage.com/ju-crm/extra`)).toBeNull();
    expect(parseBucketUrl(`http://${ACCOUNT}.r2.cloudflarestorage.com/ju-crm`)).toBeNull();
    expect(parseBucketUrl("https://example.com/ju-crm")).toBeNull();
    expect(parseBucketUrl("https://r2.cloudflarestorage.com.example.com/ju-crm")).toBeNull();
    expect(parseBucketUrl(`https://${ACCOUNT}.r2.cloudflarestorage.com/JU_CRM`)).toBeNull();
    expect(parseBucketUrl(`https://${ACCOUNT}.r2.cloudflarestorage.com/ju-crm?x=1`)).toBeNull();
    expect(parseBucketUrl(`https://user:pass@${ACCOUNT}.r2.cloudflarestorage.com/ju-crm`)).toBeNull();
    expect(parseBucketUrl("ju-crm")).toBeNull();
  });
});

describe("safeKey and objectUrl", () => {
  it("accepts the addresses the app makes", () => {
    expect(objectUrl(ADDRESS, "packages/65f0c0ffee65f0c0ffee65f0/a1b2c3d4e5f6-Goa-Weekend.pdf")).toBe(`${ADDRESS.origin}/ju-crm-dev/packages/65f0c0ffee65f0c0ffee65f0/a1b2c3d4e5f6-Goa-Weekend.pdf`);
    expect(safeKey("backups/ju-crm-2026-12-19.json.gz")).toBe("backups/ju-crm-2026-12-19.json.gz");
    expect(safeKey("health/selftest.txt")).toBe("health/selftest.txt");
  });
  it("refuses anything that could point somewhere else", () => {
    for (const bad of ["", "/packages/x.pdf", "packages//x.pdf", "packages/../backups/x.gz", "packages/./x.pdf", "packages/x.pdf/", "packages/my file.pdf", "packages/x.pdf?versions", "packages/x%2F..%2Fy", "packages\\x.pdf", "a".repeat(501)])
      expect(() => safeKey(bad), bad).toThrow("Bad file path.");
  });
});

describe("listUrl", () => {
  it("asks for one folder, and for the next page when there is one", () => {
    expect(listUrl(ADDRESS, "backups/")).toBe(`${ADDRESS.origin}/ju-crm-dev?list-type=2&prefix=backups%2F`);
    expect(listUrl(ADDRESS, "backups/", "abc+/=")).toBe(`${ADDRESS.origin}/ju-crm-dev?list-type=2&prefix=backups%2F&continuation-token=abc%2B%2F%3D`);
  });
});

describe("parseList", () => {
  const xml = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>ju-crm-dev</Name>${inner}</ListBucketResult>`;
  it("reads names, sizes and times", () => {
    const { objects, next } = parseList(
      xml(
        `<Contents><Key>backups/ju-crm-2026-12-18.json.gz</Key><Size>2048</Size><LastModified>2026-12-17T16:00:05.123Z</LastModified><ETag>&quot;abc&quot;</ETag><StorageClass>STANDARD</StorageClass></Contents>` +
          `<Contents><Key>backups/a&amp;b.gz</Key><Size>7</Size><LastModified>2026-12-18T16:00:00.000Z</LastModified></Contents><IsTruncated>false</IsTruncated><KeyCount>2</KeyCount>`,
      ),
    );
    expect(objects).toEqual([
      { key: "backups/ju-crm-2026-12-18.json.gz", size: 2048, lastModified: new Date("2026-12-17T16:00:05.123Z") },
      { key: "backups/a&b.gz", size: 7, lastModified: new Date("2026-12-18T16:00:00.000Z") },
    ]);
    expect(next).toBeUndefined();
  });
  it("an empty folder is an empty list", () => {
    expect(parseList(xml("<KeyCount>0</KeyCount><IsTruncated>false</IsTruncated>"))).toEqual({ objects: [], next: undefined });
  });
  it("says when there is another page", () => {
    expect(parseList(xml("<Contents><Key>a</Key><Size>1</Size><LastModified>2026-12-18T16:00:00.000Z</LastModified></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>tok/en==</NextContinuationToken>")).next).toBe("tok/en==");
  });
});

describe("errorCode", () => {
  it("picks the short reason out of an error answer", () => {
    expect(errorCode(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>`)).toBe("AccessDenied");
    expect(errorCode("")).toBeUndefined();
  });
});
