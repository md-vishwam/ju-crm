import "server-only";
import { AwsClient } from "aws4fetch";
import { errorCode, listUrl, objectUrl, parseBucketUrl, parseList, type R2Object } from "./r2-address";

/**
 * Cloudflare R2: the private bucket that holds uploaded files and the nightly backups. Nothing in it
 * has a public address; every request is signed with the bucket's own key.
 *
 * Three settings turn it on: R2_BUCKET_URL (the bucket's S3 address), R2_ACCESS_KEY_ID and
 * R2_SECRET_ACCESS_KEY (an R2 API token limited to this one bucket, Object Read & Write).
 */
const settings = () => {
  const address = parseBucketUrl(process.env.R2_BUCKET_URL);
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  return address && accessKeyId && secretAccessKey ? { address, accessKeyId, secretAccessKey } : null;
};

export const r2Enabled = () => settings() !== null;

/** Set but not usable: a typo in the address is easier to find when something says so. */
export const r2Misconfigured = () => !!process.env.R2_BUCKET_URL?.trim() && !r2Enabled();

let cached: { id: string; client: AwsClient } | null = null;
const open = () => {
  const s = settings();
  if (!s) throw new Error("File storage is not set up.");
  // R2 ignores the region but the signature needs one; "auto" is what Cloudflare asks for.
  if (cached?.id !== s.accessKeyId) cached = { id: s.accessKeyId, client: new AwsClient({ accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey, service: "s3", region: "auto", retries: 2 }) };
  return { client: cached.client, address: s.address };
};

const TIMEOUT_MS = 20_000;

const failed = async (res: Response, doing: string) => {
  const code = errorCode(await res.text().catch(() => ""));
  return new Error(`File storage could not ${doing} (${res.status}${code ? ` ${code}` : ""}).`);
};

export async function r2Put(key: string, data: Buffer, contentType: string): Promise<void> {
  const { client, address } = open();
  const res = await client.fetch(objectUrl(address, key), { method: "PUT", body: new Uint8Array(data), headers: { "Content-Type": contentType }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw await failed(res, "save the file");
  await res.arrayBuffer();
}

/** The file's bytes, or null when it is not there. */
export async function r2Get(key: string): Promise<Buffer | null> {
  const { client, address } = open();
  const res = await client.fetch(objectUrl(address, key), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) {
    await res.arrayBuffer();
    return null;
  }
  if (!res.ok) throw await failed(res, "read the file");
  return Buffer.from(await res.arrayBuffer());
}

/** Removes a file. One that is already gone is not an error. */
export async function r2Delete(key: string): Promise<void> {
  const { client, address } = open();
  const res = await client.fetch(objectUrl(address, key), { method: "DELETE", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok && res.status !== 404) throw await failed(res, "remove the file");
  await res.arrayBuffer();
}

/** Every file whose address starts with `prefix` (up to 5,000). */
export async function r2List(prefix: string): Promise<R2Object[]> {
  const { client, address } = open();
  const all: R2Object[] = [];
  let continuation: string | undefined;
  for (let page = 0; page < 5; page++) {
    const res = await client.fetch(listUrl(address, prefix, continuation), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw await failed(res, "list the files");
    const { objects, next } = parseList(await res.text());
    all.push(...objects);
    if (!next) break;
    continuation = next;
  }
  return all;
}
