/**
 * Where the Cloudflare R2 bucket is, and how its answers are read. No network here, so it can be tested.
 *
 * R2_BUCKET_URL is the bucket's S3 address from its Settings page in Cloudflare:
 * https://<account>.r2.cloudflarestorage.com/<bucket-name>
 */
export interface R2Address {
  /** https://<account>.r2.cloudflarestorage.com */
  origin: string;
  bucket: string;
}

export function parseBucketUrl(raw: string | undefined): R2Address | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".r2.cloudflarestorage.com")) return null;
  if (url.search || url.hash || url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  // Bucket names: 3 to 63 lower-case letters, digits and hyphens.
  if (parts.length !== 1 || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(parts[0])) return null;
  return { origin: url.origin, bucket: parts[0] };
}

/**
 * File addresses inside the bucket are ours to choose: folder/part/name, each part made of letters,
 * digits, dot, dash and underscore. Anything else is refused, so a crafted name can't reach another file.
 */
export function safeKey(key: string): string {
  const ok = key.length <= 500 && /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(key) && key.split("/").every((part) => part !== "." && part !== "..");
  if (!ok) throw new Error("Bad file path.");
  return key;
}

export const objectUrl = (a: R2Address, key: string) => `${a.origin}/${a.bucket}/${safeKey(key)}`;

export function listUrl(a: R2Address, prefix: string, continuation?: string): string {
  const url = new URL(`${a.origin}/${a.bucket}`);
  url.searchParams.set("list-type", "2");
  url.searchParams.set("prefix", prefix);
  if (continuation) url.searchParams.set("continuation-token", continuation);
  return url.toString();
}

export interface R2Object {
  key: string;
  size: number;
  lastModified: Date;
}

const unescapeXml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Reads the bucket's answer to a "list files" request. `next` is set when there are more to fetch. */
export function parseList(xml: string): { objects: R2Object[]; next?: string } {
  const objects: R2Object[] = [];
  for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const tag = (name: string) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(m[1])?.[1];
    const key = tag("Key");
    if (!key) continue;
    objects.push({ key: unescapeXml(key), size: Number(tag("Size") ?? 0) || 0, lastModified: new Date(tag("LastModified") ?? 0) });
  }
  const next = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] : undefined;
  return { objects, next: next ? unescapeXml(next) : undefined };
}

/** The short reason in an error answer from the bucket, e.g. "AccessDenied". */
export const errorCode = (xml: string) => /<Code>([^<]{1,80})<\/Code>/.exec(xml)?.[1];
