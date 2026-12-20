import "server-only";
import { AwsV4Signer } from "aws4fetch";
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

const open = () => {
  const s = settings();
  if (!s) throw new Error("File storage is not set up.");
  return s;
};

const TIMEOUT_MS = 20_000;
const TRIES = 3;

/**
 * Signs one request and sends it. A request that the bucket fails with a busy or broken answer is
 * tried again, signed afresh; everything done here is safe to repeat.
 *
 * The signed request is sent as an address plus plain options with the bytes themselves as the body,
 * never as a ready-made Request object. Next wraps `fetch`, and when it is handed a Request it can
 * rebuild it around the body as a stream of unknown length; R2 refuses an upload that does not say
 * its length (411 MissingContentLength). Bytes always carry their length.
 */
async function send(url: string, options: { method?: "GET" | "PUT" | "DELETE"; body?: Uint8Array<ArrayBuffer>; contentType?: string } = {}): Promise<Response> {
  const { accessKeyId, secretAccessKey } = open();
  const method = options.method ?? "GET";
  let res: Response | undefined;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    // R2 ignores the region but the signature needs one; "auto" is what Cloudflare asks for.
    const signed = await new AwsV4Signer({ url, method, headers: options.contentType ? { "Content-Type": options.contentType } : undefined, body: options.body, accessKeyId, secretAccessKey, service: "s3", region: "auto" }).sign();
    res = await fetch(signed.url, { method, headers: Object.fromEntries(signed.headers), body: options.body, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status < 500 && res.status !== 429) return res;
    if (attempt < TRIES - 1) {
      await res.arrayBuffer().catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 150 * 2 ** attempt));
    }
  }
  return res!;
}

const failed = async (res: Response, doing: string) => {
  const code = errorCode(await res.text().catch(() => ""));
  return new Error(`File storage could not ${doing} (${res.status}${code ? ` ${code}` : ""}).`);
};

export async function r2Put(key: string, data: Buffer, contentType: string): Promise<void> {
  const res = await send(objectUrl(open().address, key), { method: "PUT", body: new Uint8Array(data), contentType });
  if (!res.ok) throw await failed(res, "save the file");
  await res.arrayBuffer();
}

/** The file's bytes, or null when it is not there. */
export async function r2Get(key: string): Promise<Buffer | null> {
  const res = await send(objectUrl(open().address, key));
  if (res.status === 404) {
    await res.arrayBuffer();
    return null;
  }
  if (!res.ok) throw await failed(res, "read the file");
  return Buffer.from(await res.arrayBuffer());
}

/** Removes a file. One that is already gone is not an error. */
export async function r2Delete(key: string): Promise<void> {
  const res = await send(objectUrl(open().address, key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw await failed(res, "remove the file");
  await res.arrayBuffer();
}

/** Every file whose address starts with `prefix` (up to 5,000). */
export async function r2List(prefix: string): Promise<R2Object[]> {
  const { address } = open();
  const all: R2Object[] = [];
  let continuation: string | undefined;
  for (let page = 0; page < 5; page++) {
    const res = await send(listUrl(address, prefix, continuation));
    if (!res.ok) throw await failed(res, "list the files");
    const { objects, next } = parseList(await res.text());
    all.push(...objects);
    if (!next) break;
    continuation = next;
  }
  return all;
}
