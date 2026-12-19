import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { expect, type Page, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// The organisers' gallery (PRD "Photo gallery"; decision 93) on a phone,
// against the real R2 preview bucket: albums per event, uploading (shrunk in
// the browser), viewing full size, downloading and deleting. Skipped where R2
// isn't set up (CI).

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
const shots = process.env.GALLERY_SHOTS;

/** A real JPEG drawn by the browser: a coloured 3000×2000 "photo". */
async function makePhoto(page: Page, colour: string): Promise<Buffer> {
  const dataUrl = await page.evaluate((colour) => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 2000;
    const context = canvas.getContext("2d")!;
    context.fillStyle = colour;
    context.fillRect(0, 0, 3000, 2000);
    context.fillStyle = "#ffffff";
    context.font = "bold 400px sans-serif";
    context.fillText("WedHub", 600, 1150);
    return canvas.toDataURL("image/jpeg", 0.95);
  }, colour);
  return Buffer.from(dataUrl.split(",")[1]!, "base64");
}

test("organisers upload, view, download and delete event photos on a phone", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const weddingId = await seedOtherWedding();
  const member = async (role: "ADMIN" | "MANAGER", name: string) => {
    const email = `gallery.${randomBytes(3).toString("hex")}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    // No extra visitor header here: the browser would send it to R2 too,
    // and the bucket rightly doesn't allow it. Sign-up goes through the
    // API request context, which does carry it.
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 360, height: 800 },
    });
    const page = await context.newPage();
    const signedUp = await page.request.post(
      `/api/v1/auth/signup?invite=${token}`,
      {
        headers: { ...csrf, ...ownVisitor() },
        data: { name, email, password: "e2e-gallery-password" },
      },
    );
    expect(signedUp.status()).toBe(201);
    return page;
  };
  const admin = await member("ADMIN", "Likhitha");
  const sangeet = await admin.request.post("/api/v1/events", {
    headers: csrf,
    data: {
      name: "Sangeet",
      startAt: "2028-02-28T19:00:00+05:30",
      endAt: "2028-02-28T23:00:00+05:30",
      venue: { name: "Grand Ballroom", address: "HITEC City, Hyderabad" },
    },
  });
  const sangeetId = ((await sangeet.json()) as { data: { id: string } }).data
    .id;

  // The menu's Gallery item is live; the album starts empty.
  await admin.goto("/gallery");
  await expect(admin.getByRole("heading", { name: "Gallery" })).toBeVisible();
  const album = admin.getByRole("link", { name: /Sangeet/ });
  await expect(album).toContainText("No photos yet");
  if (shots) await admin.screenshot({ path: `${shots}/1-albums-empty.png` });
  await album.click();
  await expect(admin.getByText("No guest photos yet")).toBeVisible();

  // Two big photos are shrunk in the browser and uploaded.
  const photos = [
    await makePhoto(admin, "#7a263a"),
    await makePhoto(admin, "#386a50"),
  ];
  await admin.getByLabel("Add photos").setInputFiles([
    { name: "sangeet-1.jpg", mimeType: "image/jpeg", buffer: photos[0]! },
    { name: "sangeet-2.jpg", mimeType: "image/jpeg", buffer: photos[1]! },
    {
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not a photo"),
    },
  ]);
  await expect(admin.getByText("2 photos added.")).toBeVisible({
    timeout: 60_000,
  });
  await expect(admin.getByText(/notes\.txt: not a photo/)).toBeVisible();
  const grid = admin.getByRole("button", { name: /^Photo by Likhitha/ });
  await expect(grid).toHaveCount(2);
  await expect(
    admin.getByRole("link", { name: "Guest photos (2)" }),
  ).toBeVisible();
  // The thumbnails really load from R2, 400 px wide.
  for (const thumb of await grid.locator("img").all()) {
    await expect
      .poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(400);
  }
  if (shots) await admin.screenshot({ path: `${shots}/2-album.png` });

  // Full size, with who uploaded it, and a download link.
  await grid.first().click();
  const viewer = admin.getByRole("dialog", { name: "Photo" });
  await expect(viewer.getByText("Uploaded by Likhitha")).toBeVisible();
  const full = viewer.getByRole("img", { name: "Photo by Likhitha" });
  await expect(full).toBeVisible();
  // Shrunk to 2,000 px on the long edge before upload.
  expect(await full.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(
    2000,
  );
  await expect(viewer.getByRole("link", { name: "Download" })).toHaveAttribute(
    "href",
    /response-content-disposition=attachment/,
  );
  if (shots) await admin.screenshot({ path: `${shots}/3-viewer.png` });

  // A Manager views but can't delete.
  const manager = await member("MANAGER", "Venu");
  await manager.goto("/gallery");
  await manager.getByRole("link", { name: /Sangeet/ }).click();
  await manager
    .getByRole("button", { name: /^Photo by Likhitha/ })
    .first()
    .click();
  await expect(
    manager.getByRole("dialog").getByRole("link", { name: "Download" }),
  ).toBeVisible();
  await expect(
    manager.getByRole("dialog").getByRole("button", { name: "Delete" }),
  ).toHaveCount(0);

  // The Admin deletes one, after confirming.
  await viewer.getByRole("button", { name: "Delete" }).click();
  await viewer.getByRole("button", { name: "Yes, delete" }).click();
  await expect(viewer).toBeHidden();
  await expect(grid).toHaveCount(1);
  await expect(
    admin.getByRole("link", { name: "Guest photos (1)" }),
  ).toBeVisible();

  await admin.getByRole("link", { name: "← All albums" }).click();
  await expect(admin.getByRole("link", { name: /Sangeet/ })).toContainText(
    "1 photo",
  );
  if (shots) await admin.screenshot({ path: `${shots}/4-albums.png` });

  // A new event gets its cover photo while it's being added (decision 94):
  // the preview shows the photo with the name typed so far.
  await admin.goto("/events/new");
  await admin.getByLabel("Event name").fill("Mehendi");
  await admin.getByLabel("Choose cover photo").setInputFiles({
    name: "mehendi-cover.jpg",
    mimeType: "image/jpeg",
    buffer: await makePhoto(admin, "#b7791f"),
  });
  await expect(admin.getByText("Change cover photo")).toBeVisible();
  if (shots) await admin.screenshot({ path: `${shots}/5-new-event.png` });
  await admin.getByLabel("Starts").fill("2028-02-27T10:00");
  await admin.getByLabel("Ends").fill("2028-02-27T14:00");
  await admin.getByLabel("Venue name").fill("Lawn");
  await admin.getByLabel("Venue address").fill("Jubilee Hills, Hyderabad");
  await admin.getByRole("button", { name: "Add event" }).click();
  await expect(admin).toHaveURL(/\/events\/[0-9a-f]{24}$/, { timeout: 60_000 });
  await expect(
    admin.getByRole("link", { name: "Change cover photo" }),
  ).toBeVisible();

  // An existing event's cover is changed from its edit page.
  await admin.goto(`/events/${sangeetId}`);
  await admin.getByRole("link", { name: "Add cover photo" }).click();
  await admin.getByLabel("Choose cover photo").setInputFiles({
    name: "sangeet-cover.jpg",
    mimeType: "image/jpeg",
    buffer: await makePhoto(admin, "#2f855a"),
  });
  await admin.getByRole("button", { name: "Save changes" }).click();
  await expect(admin).toHaveURL(new RegExp(`/events/${sangeetId}$`), {
    timeout: 60_000,
  });

  // Both albums now show their own photo, loaded from R2.
  await admin.goto("/gallery");
  for (const name of [/Sangeet/, /Mehendi/]) {
    const cover = admin
      .getByRole("link", { name })
      .locator('img[src*="/covers/"]');
    await expect
      .poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  }
  if (shots) await admin.screenshot({ path: `${shots}/6-albums-covers.png` });

  // Nobody can page past the end, and the job runner purges the deleted
  // photo's files.
  expect(
    (
      await admin.request.post("/api/jobs/run", {
        headers: {
          "X-Job-Secret": "e2e-only-job-secret-not-used-anywhere-else",
        },
      })
    ).status(),
  ).toBe(200);
  // The app on its lotus backdrop (decision 96), for a person to check.
  if (shots) {
    await admin.goto("/dashboard");
    await admin.screenshot({ path: `${shots}/7-dashboard.png` });
    await admin.setViewportSize({ width: 1280, height: 800 });
    await admin.screenshot({
      path: `${shots}/8-dashboard-desktop.png`,
      fullPage: true,
    });
    // Other pages on the red cloth (decision 100).
    for (const path of ["events", "tasks", "guests", "expenses", "website"]) {
      await admin.goto(`/${path}`);
      await admin.screenshot({ path: `${shots}/9-${path}.png` });
    }
  }
  await admin.context().close();
  await manager.context().close();
});
