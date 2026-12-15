import "server-only";

import { AwsClient } from "aws4fetch";

import { requireService, type ServerEnv } from "@/platform/env";

// File storage in Cloudflare R2 (System Design "File uploads, gallery and
// exports"; decision 92). The bucket is private: browsers upload with signed
// PUT links and view with signed GET links, so file bytes never pass through
// the app. Links are signed locally, without calling R2; only `exists` and
// `remove` make a request. R2 speaks the S3 API, signed with aws4fetch.

/** What the rest of the app needs from storage; tests pass a fake. */
export interface Storage {
  /** A link the browser can PUT one file to, with this Content-Type. */
  signPut(key: string, contentType: string, seconds: number): Promise<string>;
  /** A link to view the file, or to download it under `downloadName`. */
  signGet(key: string, seconds: number, downloadName?: string): Promise<string>;
  /** The file's size in bytes, or null when it isn't there. */
  sizeOf(key: string): Promise<number | null>;
  /** Deletes the file; one that is already gone is fine. */
  remove(key: string): Promise<void>;
}

/** Signed links last at most 7 days (S3's limit). */
const MAX_SECONDS = 7 * 24 * 60 * 60;

function checkKey(key: string): void {
  // Keys are built by the app; anything else is a bug, not user input.
  if (!/^[\w-]+(\/[\w.-]+)*$/.test(key) || key.includes("..")) {
    throw new Error(`Bad storage key: ${key}`);
  }
}

function checkSeconds(seconds: number): void {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_SECONDS) {
    throw new Error(`Bad link lifetime: ${seconds}`);
  }
}

/** For tests: a fixed signing time, "YYYYMMDDTHHMMSSZ". */
interface R2Options {
  datetime?: string;
  fetchImpl?: typeof fetch;
}

/** Storage backed by the R2 bucket in the environment (`R2_*`). */
export function r2Storage(
  env?: ServerEnv,
  { datetime, fetchImpl = fetch }: R2Options = {},
): Storage {
  const config = requireService("r2", env);
  const client = new AwsClient({
    accessKeyId: config.R2_ACCESS_KEY_ID,
    secretAccessKey: config.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  const base = `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${config.R2_BUCKET}`;
  const urlOf = (key: string) => {
    checkKey(key);
    return new URL(`${base}/${key}`);
  };

  async function presign(
    url: URL,
    method: "GET" | "PUT",
    seconds: number,
    headers?: Record<string, string>,
  ): Promise<string> {
    checkSeconds(seconds);
    url.searchParams.set("X-Amz-Expires", String(seconds));
    const signed = await client.sign(url.toString(), {
      method,
      headers,
      // allHeaders: sign Content-Type too, which aws4fetch skips by default.
      aws: { signQuery: true, allHeaders: true, ...(datetime && { datetime }) },
    });
    return signed.url;
  }

  return {
    async signPut(key, contentType, seconds) {
      // The Content-Type is signed, so the browser must send exactly it.
      return presign(urlOf(key), "PUT", seconds, {
        "content-type": contentType,
      });
    },
    async signGet(key, seconds, downloadName) {
      const url = urlOf(key);
      if (downloadName) {
        const safe = downloadName.replace(/[^\w.-]/g, "_");
        url.searchParams.set(
          "response-content-disposition",
          `attachment; filename="${safe}"`,
        );
      }
      return presign(url, "GET", seconds);
    },
    async sizeOf(key) {
      const response = await fetchImpl(
        await client.sign(urlOf(key).toString(), { method: "HEAD" }),
      );
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`R2 HEAD answered ${response.status}`);
      }
      return Number(response.headers.get("content-length") ?? 0);
    },
    async remove(key) {
      const response = await fetchImpl(
        await client.sign(urlOf(key).toString(), { method: "DELETE" }),
      );
      // R2 answers 204 whether or not the file existed.
      if (!response.ok && response.status !== 404) {
        throw new Error(`R2 DELETE answered ${response.status}`);
      }
    },
  };
}

let shared: Storage | undefined;

/**
 * The app's storage. Throws 503 SERVICE_NOT_CONFIGURED while the R2
 * variables aren't all set (decision 15).
 */
export function getStorage(): Storage {
  shared ??= r2Storage();
  return shared;
}
