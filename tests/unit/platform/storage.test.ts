import { describe, expect, it } from "vitest";

import { AppError } from "@/platform/errors";
import { parseServerEnv } from "@/platform/env";
import { r2Storage } from "@/platform/storage";

// System Design "File uploads, gallery and exports"; decision 92. Links are
// signed locally, so these tests need no network and no real keys.

const env = parseServerEnv({
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
  R2_BUCKET: "mmm-test",
});
const datetime = "20271115T060000Z";
const key = "weddings/w1/photos/e1/guest/p1.jpg";

describe("R2 storage", () => {
  it("signs an upload link for one file and one Content-Type", async () => {
    const url = new URL(
      await r2Storage(env, { datetime }).signPut(key, "image/jpeg", 600),
    );
    expect(url.origin).toBe(
      "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
    );
    expect(url.pathname).toBe(`/mmm-test/${key}`);
    const query = url.searchParams;
    expect(query.get("X-Amz-Expires")).toBe("600");
    expect(query.get("X-Amz-Date")).toBe(datetime);
    expect(query.get("X-Amz-Credential")).toBe(
      "test-access-key/20271115/auto/s3/aws4_request",
    );
    // The browser must send exactly this type, or R2 refuses the upload.
    expect(query.get("X-Amz-SignedHeaders")).toContain("content-type");
    expect(query.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    // Never the secret itself.
    expect(url.toString()).not.toContain("test-secret-key");

    // A different type gives a different signature.
    const png = new URL(
      await r2Storage(env, { datetime }).signPut(key, "image/png", 600),
    );
    expect(png.searchParams.get("X-Amz-Signature")).not.toBe(
      query.get("X-Amz-Signature"),
    );
  });

  it("signs view and download links", async () => {
    const storage = r2Storage(env, { datetime });
    const view = new URL(await storage.signGet(key, 3600));
    expect(view.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(view.searchParams.has("response-content-disposition")).toBe(false);
    const download = new URL(
      await storage.signGet(key, 3600, "photo 1/../x.jpg"),
    );
    expect(download.searchParams.get("response-content-disposition")).toBe(
      'attachment; filename="photo_1_.._x.jpg"',
    );
  });

  it("refuses keys and lifetimes the app never makes", async () => {
    const storage = r2Storage(env, { datetime });
    for (const bad of ["", "/x", "a//b", "a/../b", "a b", "a/b?c"]) {
      await expect(storage.signPut(bad, "image/jpeg", 600)).rejects.toThrow(
        "Bad storage key",
      );
    }
    for (const seconds of [0, 1.5, 8 * 24 * 60 * 60]) {
      await expect(storage.signGet(key, seconds)).rejects.toThrow(
        "Bad link lifetime",
      );
    }
  });

  it("reads a file's size and deletes files, signed", async () => {
    const calls: { method: string; url: string; auth: string | null }[] = [];
    const fetchImpl = (async (request: Request) => {
      calls.push({
        method: request.method,
        url: request.url,
        auth: request.headers.get("authorization"),
      });
      if (request.url.endsWith("missing.jpg")) {
        return new Response(null, { status: 404 });
      }
      return new Response(null, {
        status: request.method === "DELETE" ? 204 : 200,
        headers: { "content-length": "51234" },
      });
    }) as typeof fetch;
    const storage = r2Storage(env, { fetchImpl });
    expect(await storage.sizeOf(key)).toBe(51234);
    expect(await storage.sizeOf("weddings/w1/missing.jpg")).toBeNull();
    await storage.remove(key);
    expect(calls.map((call) => call.method)).toEqual([
      "HEAD",
      "HEAD",
      "DELETE",
    ]);
    for (const call of calls) {
      expect(call.auth).toMatch(/^AWS4-HMAC-SHA256 Credential=test-access-key/);
    }
  });

  it("is unavailable (503) until all four R2 variables are set", () => {
    const partial = parseServerEnv({ R2_BUCKET: "mmm-test" });
    let error: unknown;
    try {
      r2Storage(partial);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "SERVICE_NOT_CONFIGURED",
      httpStatus: 503,
    });
  });
});
