import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// The public wedding website (PRD "Wedding website", key flow F9; API
// Design `PATCH /wedding/website`, `GET /public/w/{slug}`; decision 85).
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

test("coming soon until an Admin publishes; then names, date and, if chosen, event dates", async ({
  page,
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  // The seeded "other" wedding: Other & Wedding, 1 March 2028, Chennai.
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  await page.setExtraHTTPHeaders(ownVisitor());
  const join = async (
    request: typeof page.request,
    role: "ADMIN" | "MANAGER",
    name: string,
  ) => {
    const email = `website.${role.toLowerCase()}.${tag}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: csrf,
      data: { name, email, password: "e2e-website-password" },
    });
    expect(res.status()).toBe(201);
  };
  await join(page.request, "ADMIN", "Likhitha");
  const wedding = (await (await page.request.get("/api/v1/wedding")).json())
    .data.wedding;
  const path = `/w/${wedding.slug}`;
  await page.request.patch("/api/v1/wedding", {
    headers: csrf,
    data: { description: "Two families, one celebration." },
  });
  await page.request.post("/api/v1/events", {
    headers: csrf,
    data: {
      name: "Sangeet",
      startAt: "2028-02-29T19:00:00+05:30",
      endAt: "2028-02-29T23:00:00+05:30",
      venue: { name: "Secret Hall", address: "12 Quiet Road" },
      dressCode: "Silk",
    },
  });

  // A visitor on a phone, with no account.
  const visitorContext = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
    extraHTTPHeaders: ownVisitor(),
  });
  const visitor = await visitorContext.newPage();
  await visitor.goto(path);
  await expect(
    visitor.getByRole("heading", { name: "Another wedding" }),
  ).toBeVisible();
  await expect(visitor.getByText(/website is coming soon/)).toBeVisible();
  await expect(visitor.getByText("Two families")).toHaveCount(0);

  // The Admin sees a preview of the unpublished site.
  await page.goto(path);
  await expect(
    page.getByText(/^Preview: the website isn't published/),
  ).toBeVisible();
  await expect(page.getByText("Two families, one celebration.")).toBeVisible();

  // Only an Admin publishes.
  const manager = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: ownVisitor(),
  });
  await join(manager, "MANAGER", "Priya");
  expect(
    (
      await manager.patch("/api/v1/wedding/website", {
        headers: csrf,
        data: { published: true },
      })
    ).status(),
  ).toBe(403);
  const published = await page.request.patch("/api/v1/wedding/website", {
    headers: csrf,
    data: { published: true },
  });
  expect(published.status()).toBe(200);
  expect((await published.json()).data.wedding.website).toEqual({
    published: true,
    showEventsPublicly: false,
  });
  expect(
    (
      await page.request.patch("/api/v1/wedding/website", {
        headers: csrf,
        data: {},
      })
    ).status(),
  ).toBe(400);

  await visitor.reload();
  await expect(
    visitor.getByRole("heading", { name: "Other & Wedding" }),
  ).toBeVisible();
  await expect(visitor.getByText("1 March 2028 · Chennai")).toBeVisible();
  await expect(
    visitor.getByText("Two families, one celebration."),
  ).toBeVisible();
  await expect(visitor.getByText("Celebrations")).toHaveCount(0);
  await expect(visitor.getByText(/Preview:/)).toHaveCount(0);
  await expect(visitor).toHaveTitle("Other & Wedding · Another wedding");
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );

  // Events listed: names and dates, never venues, times or dress code.
  await page.request.patch("/api/v1/wedding/website", {
    headers: csrf,
    data: { showEventsPublicly: true },
  });
  await visitor.reload();
  const events = visitor.getByRole("region", { name: "Celebrations" });
  await expect(events.getByText("Sangeet")).toBeVisible();
  await expect(events.getByText("Tuesday, 29 February 2028")).toBeVisible();
  const text = await visitor.locator("body").innerText();
  for (const secret of ["Secret Hall", "Quiet Road", "Silk", "7:00 PM"]) {
    expect(text).not.toContain(secret);
  }
  expect(
    await visitor.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  // The traditional look (decision 95), for a person to check by eye.
  if (process.env.WEBSITE_SHOTS) {
    await visitor.screenshot({
      path: `${process.env.WEBSITE_SHOTS}/website-phone.png`,
      fullPage: true,
    });
    await visitor.setViewportSize({ width: 1280, height: 800 });
    await visitor.screenshot({
      path: `${process.env.WEBSITE_SHOTS}/website-desktop.png`,
      fullPage: true,
    });
    await visitor.setViewportSize({ width: 360, height: 800 });
  }

  // The API says the same; an unknown address says so.
  const api = await visitor.request.get(`/api/v1/public/w/${wedding.slug}`);
  expect(api.status()).toBe(200);
  expect((await api.json()).data).toMatchObject({
    published: true,
    events: [{ name: "Sangeet", date: "2028-02-29" }],
  });
  expect(
    (await visitor.request.get("/api/v1/public/w/nobody-weds-nobody")).status(),
  ).toBe(404);
  await visitor.goto("/w/nobody-weds-nobody");
  await expect(
    visitor.getByRole("heading", {
      name: "There's no wedding at this address",
    }),
  ).toBeVisible();

  // Unpublished again: coming soon.
  await page.request.patch("/api/v1/wedding/website", {
    headers: csrf,
    data: { published: false },
  });
  await visitor.goto(path);
  await expect(visitor.getByText(/website is coming soon/)).toBeVisible();
  await visitorContext.close();
  await manager.dispose();
});

test("an Admin publishes from the Website page on a phone; a Manager can only share", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 800 });
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  await page.setExtraHTTPHeaders(ownVisitor());
  const join = async (
    request: typeof page.request,
    role: "ADMIN" | "MANAGER",
    name: string,
  ) => {
    const email = `website.ui.${role.toLowerCase()}.${tag}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: csrf,
      data: { name, email, password: "e2e-website-password" },
    });
    expect(res.status()).toBe(201);
  };
  await join(page.request, "ADMIN", "Likhitha");
  const slug = (await (await page.request.get("/api/v1/wedding")).json()).data
    .wedding.slug as string;
  await page.request.patch("/api/v1/wedding", {
    headers: csrf,
    data: { description: "Two families, one celebration." },
  });
  const pelli = (
    await (
      await page.request.post("/api/v1/events", {
        headers: csrf,
        data: {
          name: "Pelli",
          startAt: "2028-03-01T10:00:00+05:30",
          endAt: "2028-03-01T14:00:00+05:30",
          venue: { name: "Hall", address: "Road" },
        },
      })
    ).json()
  ).data.id;

  // The dashboard card: not published yet, with the link it will have.
  await page.goto("/dashboard");
  await expect(page.getByText("Not published").first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: new RegExp(`/w/${slug}$`) }),
  ).toBeVisible();

  // The Website page from the menu.
  await page.goto("/website");
  await expect(page.getByText("Not published")).toBeVisible();
  await expect(page.getByText("Two families, one celebration.")).toBeVisible();
  const share = page.getByRole("link", { name: /Share on WhatsApp/ });
  expect(decodeURIComponent((await share.getAttribute("href"))!)).toContain(
    `/w/${slug}`,
  );
  await page.getByRole("button", { name: "Publish website" }).click();
  await expect(page.getByText("Published", { exact: true })).toBeVisible();
  await page
    .getByRole("checkbox", { name: /Show event names and dates/ })
    .check();
  await expect(page.getByText("1 event, names and dates only")).toBeVisible();
  expect(
    (await (await page.request.get("/api/v1/wedding")).json()).data.wedding
      .website,
  ).toEqual({ published: true, showEventsPublicly: true });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);

  // A Manager sees it and can share, but not change it.
  const managerContext = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
    extraHTTPHeaders: ownVisitor(),
  });
  const manager = await managerContext.newPage();
  await join(manager.request, "MANAGER", "Priya");
  await manager.goto("/website");
  await expect(manager.getByText("Published", { exact: true })).toBeVisible();
  await expect(
    manager.getByRole("button", { name: /Publish website|Unpublish/ }),
  ).toHaveCount(0);
  await expect(
    manager.getByRole("checkbox", { name: /Show event names and dates/ }),
  ).toBeDisabled();
  await expect(
    manager.getByRole("link", { name: /Share on WhatsApp/ }),
  ).toBeVisible();
  await managerContext.close();

  // The household's invitation shows the description too (personal view).
  const household = (
    await (
      await page.request.post("/api/v1/guests", {
        headers: csrf,
        data: {
          name: "Rao family",
          phone: "9876599901",
          side: "BRIDE",
          allowedCount: 2,
          invitedEventIds: [pelli],
        },
      })
    ).json()
  ).data;
  await page.goto(new URL(household.inviteUrl).pathname);
  await expect(page.getByText("Two families, one celebration.")).toBeVisible();
});
