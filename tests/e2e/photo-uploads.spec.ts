import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { expect, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// Storage and uploads against the real R2 preview bucket (System Design "File
// uploads, gallery and exports"; API Design "Gallery and upload endpoints";
// decision 92): the browser sends the files straight to R2, which proves the
// bucket's CORS rules and the signed links, then the app confirms, signs a
// download and purges a deleted photo. Skipped where R2 isn't set up (CI).

const envFile = new URL("../../.env.local", import.meta.url);
const local = existsSync(envFile)
  ? parseEnv(readFileSync(envFile, "utf8"))
  : {};
const hasR2 = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
].every((name) => process.env[name] ?? local[name]);

test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.skip(!hasR2, "needs the R2 preview bucket in .env.local");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };
const JOB_SECRET = "e2e-only-job-secret-not-used-anywhere-else";

test("a photo goes from the browser straight to R2, then is confirmed, downloaded and purged", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const weddingId = await seedOtherWedding();
  const email = `uploads.${randomBytes(3).toString("hex")}@example.com`;
  const token = await seedInvite({
    email,
    role: "ADMIN",
    weddingId,
    name: "Likhitha",
  });
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: ownVisitor(),
  });
  const page = await context.newPage();
  expect(
    (
      await page.request.post(`/api/v1/auth/signup?invite=${token}`, {
        headers: csrf,
        data: { name: "Likhitha", email, password: "e2e-uploads-password" },
      })
    ).status(),
  ).toBe(201);
  const event = await (
    await page.request.post("/api/v1/events", {
      headers: csrf,
      data: {
        name: "Sangeet",
        startAt: "2028-02-28T19:00:00+05:30",
        endAt: "2028-02-28T23:00:00+05:30",
        venue: { name: "Grand Ballroom", address: "HITEC City, Hyderabad" },
      },
    })
  ).json();

  // Made-up bytes: R2 stores whatever it's sent.
  const full = `photo-${randomBytes(8).toString("hex")}`.repeat(50);
  const thumb = "thumb".repeat(20);
  const reserved = await page.request.post("/api/v1/photos/uploads", {
    headers: csrf,
    data: {
      eventId: event.data.id,
      album: "GUEST",
      files: [
        {
          clientId: "a1",
          contentType: "image/jpeg",
          bytes: full.length,
          thumbBytes: thumb.length,
          width: 2000,
          height: 1333,
        },
      ],
    },
  });
  expect(reserved.status()).toBe(200);
  const [upload] = (await reserved.json()).data.uploads;
  expect(upload.putUrl).toContain(".r2.cloudflarestorage.com/");

  // From the app's own page, as a phone would: CORS must allow it. A tab
  // without the tests' extra visitor header, which a browser would add to
  // the R2 request too and which the bucket rightly doesn't allow.
  const phone = await (await browser.newContext({ baseURL })).newPage();
  await phone.goto("/login");
  const put = (url: string, type: string, body: string) =>
    phone.evaluate(
      async ([url, type, body]) => {
        try {
          const response = await fetch(url!, {
            method: "PUT",
            headers: { "Content-Type": type! },
            body,
          });
          return response.status;
        } catch {
          return 0; // blocked by CORS or the network
        }
      },
      [url, type, body],
    );
  // The type is part of the signature: anything else is refused.
  expect(await put(upload.putUrl, "image/png", full)).not.toBe(200);
  expect(await put(upload.putUrl, "image/jpeg", full)).toBe(200);

  // Confirming before the thumbnail is there lists it as missing.
  const confirm = async () =>
    (
      await (
        await page.request.post("/api/v1/photos/complete", {
          headers: csrf,
          data: { photoIds: [upload.photoId] },
        })
      ).json()
    ).data;
  expect(await confirm()).toEqual({
    ready: [],
    missing: [upload.photoId],
    rejected: [],
  });
  expect(await put(upload.thumbPutUrl, "image/jpeg", thumb)).toBe(200);
  expect(await confirm()).toEqual({
    ready: [upload.photoId],
    missing: [],
    rejected: [],
  });

  // A signed download link gives back the same bytes, as an attachment.
  const download = await (
    await page.request.get(`/api/v1/photos/${upload.photoId}/download`)
  ).json();
  const file = await page.request.get(download.data.url);
  expect(file.status()).toBe(200);
  expect(await file.text()).toBe(full);
  expect(file.headers()["content-disposition"]).toBe(
    `attachment; filename="photo-${upload.photoId}.jpg"`,
  );

  // Deleting hides it now; the job runner then removes the files from R2.
  expect(
    (
      await page.request.delete(`/api/v1/photos/${upload.photoId}`, {
        headers: csrf,
      })
    ).status(),
  ).toBe(204);
  expect(
    (
      await page.request.get(`/api/v1/photos/${upload.photoId}/download`)
    ).status(),
  ).toBe(404);
  expect(
    (
      await page.request.post("/api/jobs/run", {
        headers: { "X-Job-Secret": JOB_SECRET },
      })
    ).status(),
  ).toBe(200);
  await expect
    .poll(async () => (await page.request.get(download.data.url)).status())
    .toBe(404);
  await phone.context().close();
  await context.close();
});
