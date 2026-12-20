import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { type Browser, expect, type Page, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// Event QR codes for guest photo uploads (PRD F7 step 1, "Share QR codes";
// decision 111): the Admin's QR card on the event page, downloads, replacing
// the code, and a guest with no account uploading from the QR page on a
// phone. The upload itself needs the R2 preview bucket, so it's skipped where
// R2 isn't set up (CI).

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
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };
const shots = process.env.QR_SHOTS;

async function member(
  browser: Browser,
  baseURL: string | undefined,
  weddingId: Awaited<ReturnType<typeof seedOtherWedding>>,
  role: "ADMIN" | "MANAGER",
  name: string,
): Promise<Page> {
  const email = `qr.${randomBytes(3).toString("hex")}@example.com`;
  const token = await seedInvite({ email, role, weddingId, name });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
  });
  const page = await context.newPage();
  const signedUp = await page.request.post(
    `/api/v1/auth/signup?invite=${token}`,
    {
      headers: { ...csrf, ...ownVisitor() },
      data: { name, email, password: "e2e-qr-password" },
    },
  );
  expect(signedUp.status()).toBe(201);
  return page;
}

async function addEvent(admin: Page, name: string): Promise<string> {
  const created = await admin.request.post("/api/v1/events", {
    headers: csrf,
    data: {
      name,
      startAt: "2028-03-10T19:00:00+05:30",
      endAt: "2028-03-10T23:00:00+05:30",
      venue: { name: "Grand Ballroom", address: "HITEC City, Hyderabad" },
    },
  });
  expect(created.status()).toBe(201);
  return ((await created.json()) as { data: { id: string } }).data.id;
}

/** A guest's phone: no account, its own address for the per-IP limits. */
async function guestPhone(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
  });
  // Only to our app: R2 rightly refuses extra headers.
  const visitor = ownVisitor();
  await context.route(`${baseURL}/**`, (route) =>
    route.continue({
      headers: { ...route.request().headers(), ...visitor },
    }),
  );
  return context.newPage();
}

test("an Admin prints and replaces an event's upload QR code; a Manager can't", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const weddingId = await seedOtherWedding();
  const admin = await member(browser, baseURL, weddingId, "ADMIN", "Likhitha");
  const eventId = await addEvent(admin, "Sangeet");

  await admin.goto(`/events/${eventId}`);
  const card = admin.getByRole("region", { name: "Photo upload QR code" });
  await expect(card).toBeVisible();
  const qr = card.getByRole("img", { name: /QR code that opens/ });
  await expect
    .poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  const link = (await card.getByTitle(/\/u\//).textContent())!.trim();
  expect(link).toMatch(/\/u\/[\w-]{43}$/);
  if (shots) {
    await card.scrollIntoViewIfNeeded();
    await admin.screenshot({ path: `${shots}/1-qr-card.png` });
  }

  // Both downloads are real images, named after the event.
  const png = await admin.request.get(
    `/api/v1/events/${eventId}/qr?format=png&download=1`,
  );
  expect(png.status()).toBe(200);
  expect(png.headers()["content-type"]).toBe("image/png");
  expect(png.headers()["content-disposition"]).toBe(
    'attachment; filename="photo-upload-qr-sangeet.png"',
  );
  expect((await png.body()).subarray(1, 4).toString()).toBe("PNG");
  const svg = await admin.request.get(
    `/api/v1/events/${eventId}/qr?format=svg`,
  );
  expect(svg.headers()["content-type"]).toBe("image/svg+xml");
  expect(await svg.text()).toContain("<svg");

  // A Manager sees the event but not its QR code.
  const manager = await member(browser, baseURL, weddingId, "MANAGER", "Venu");
  await manager.goto(`/events/${eventId}`);
  await expect(manager.getByRole("heading", { name: "Details" })).toBeVisible();
  await expect(
    manager.getByRole("region", { name: "Photo upload QR code" }),
  ).toHaveCount(0);
  expect(
    (await manager.request.get(`/api/v1/events/${eventId}/qr`)).status(),
  ).toBe(403);
  expect(
    (
      await manager.request.post(`/api/v1/events/${eventId}/upload-token`, {
        headers: csrf,
      })
    ).status(),
  ).toBe(403);

  // The QR page works for anyone, with no account.
  const guest = await guestPhone(browser, baseURL);
  await guest.goto(link);
  await expect(
    guest.getByRole("heading", { name: "Share your photos from Sangeet" }),
  ).toBeVisible();
  await expect(guest.getByLabel("Choose photos")).toBeAttached();

  // Replacing it, after a warning, stops the old code working.
  await card.getByRole("button", { name: "Replace QR code…" }).click();
  await expect(card.getByText(/printed copies of the old one/)).toBeVisible();
  await card.getByRole("button", { name: "Replace QR code" }).click();
  await expect(card.getByText("New QR code ready.")).toBeVisible();
  await expect(card.getByTitle(/\/u\//)).not.toHaveText(link);
  await guest.goto(link);
  await expect(
    guest.getByRole("heading", { name: "This QR code isn't valid any more" }),
  ).toBeVisible();
  const api = await guest.request.get(
    `/api/v1/public/u/${link.split("/u/")[1]}`,
  );
  expect(api.status()).toBe(404);
});

test.describe("uploads", () => {
  test.skip(!hasR2, "needs the R2 preview bucket in .env.local");

  test("a guest uploads from the QR page; the photo lands in the event's guest album", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    const weddingId = await seedOtherWedding();
    const admin = await member(
      browser,
      baseURL,
      weddingId,
      "ADMIN",
      "Likhitha",
    );
    const eventId = await addEvent(admin, "Haldi");
    const event = await admin.request.get(`/api/v1/events/${eventId}`);
    const { uploadUrl } = (
      (await event.json()) as {
        data: { uploadUrl: string };
      }
    ).data;

    const guest = await guestPhone(browser, baseURL);
    await guest.goto(uploadUrl);
    await expect(
      guest.getByRole("heading", { name: "Share your photos from Haldi" }),
    ).toBeVisible();
    if (shots) await guest.screenshot({ path: `${shots}/2-qr-page.png` });

    const photo = await guest.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 1600;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#b7791f";
      context.fillRect(0, 0, 2400, 1600);
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!;
    });
    await guest.getByLabel("Choose photos").setInputFiles({
      name: "haldi.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(photo, "base64"),
    });
    await expect(guest.getByText("1 photo added.")).toBeVisible({
      timeout: 60_000,
    });
    if (shots) await guest.screenshot({ path: `${shots}/3-qr-added.png` });

    // The family sees it in the guest album, credited to "Guest".
    await admin.goto("/gallery");
    await admin.getByRole("link", { name: /Haldi/ }).click();
    await expect(
      admin.getByRole("button", { name: /^Photo by Guest/ }),
    ).toHaveCount(1);
  });
});
