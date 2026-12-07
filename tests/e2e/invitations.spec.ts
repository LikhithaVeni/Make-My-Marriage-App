import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// The household's invitation page (PRD "Invitation page", key flow F6 step
// 1; API Design `GET /public/i/{token}`; decision 82).
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

test("a household opens its link on a phone; organisers see it as opened", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  // The seeded "other" wedding: Other & Wedding, 1 March 2028, Chennai.
  const weddingId = await seedOtherWedding();
  const email = `invitations.${randomBytes(3).toString("hex")}@example.com`;
  const token = await seedInvite({
    email,
    role: "ADMIN",
    weddingId,
    name: "Likhitha",
  });
  await page.setExtraHTTPHeaders(ownVisitor());
  const signedUp = await page.request.post(
    `/api/v1/auth/signup?invite=${token}`,
    {
      headers: csrf,
      data: { name: "Likhitha", email, password: "e2e-invite-password" },
    },
  );
  expect(signedUp.status()).toBe(201);
  const event = async (name: string, date: string, extra = {}) =>
    (
      await (
        await page.request.post("/api/v1/events", {
          headers: csrf,
          data: {
            name,
            startAt: `${date}T19:00:00+05:30`,
            endAt: `${date}T23:00:00+05:30`,
            venue: {
              name: "Grand Ballroom, ITC Kohenur",
              address: "HITEC City, Hyderabad",
            },
            ...extra,
          },
        })
      ).json()
    ).data.id as string;
  const sangeet = await event("Sangeet Night", "2028-02-29", {
    dressCode: "Indo-Western",
    instructions: "Valet parking at the main gate.\nDinner from 9 PM.",
  });
  const pelli = await event("Pelli", "2028-03-01");
  await event("Haldi", "2028-02-28");
  const created = await page.request.post("/api/v1/guests", {
    headers: csrf,
    data: {
      name: "Sharma family",
      phone: "9876543210",
      email: "sharma@example.com",
      side: "GROOM",
      allowedCount: 4,
      invitedEventIds: [sangeet, pelli],
    },
  });
  const household = (await created.json()).data;
  const link = new URL(household.inviteUrl).pathname;

  // The Admin opens it first: a preview, not counted.
  await page.goto(link);
  await expect(
    page.getByText(/^Preview: this is what Sharma family sees/),
  ).toBeVisible();
  expect(
    (await (await page.request.get(`/api/v1/guests/${household.id}`)).json())
      .data.inviteStatus,
  ).toBe("NOT_SENT");

  // The household, with no account, on a phone.
  const guestContext = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
    extraHTTPHeaders: ownVisitor(),
  });
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await expect(
    guest.getByRole("heading", { name: "Dear Sharma family," }),
  ).toBeVisible();
  await expect(guest.getByText(/Preview:/)).toHaveCount(0);
  await expect(
    guest.getByText("Other & Wedding invite you to celebrate with us"),
  ).toBeVisible();
  await expect(guest.getByText("1 March 2028 · Chennai")).toBeVisible();
  await expect(
    guest.getByText("Private invitation · 4 seats reserved"),
  ).toBeVisible();
  const events = guest.getByRole("region", { name: "Your events" });
  await expect(events.getByRole("heading")).toHaveText([
    "Sangeet Night",
    "Pelli",
  ]);
  await expect(events.getByText("Haldi")).toHaveCount(0);
  await expect(events.getByText("Tuesday, 29 February 2028")).toBeVisible();
  await expect(events.getByText("7:00 PM – 11:00 PM").first()).toBeVisible();
  await expect(events.getByText("Dress code: Indo-Western")).toBeVisible();
  await expect(
    events.getByText(/Valet parking at the main gate\./),
  ).toBeVisible();
  const directions = events.getByRole("link", { name: /Directions/ }).first();
  await expect(directions).toHaveAttribute("href", /google\.com\/maps/);
  await expect(directions).toHaveAttribute("rel", /noreferrer/);
  await expect(directions).toHaveAttribute("target", "_blank");
  // Private: not for search engines, and the link isn't passed on.
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await expect(guest.locator('meta[name="referrer"]')).toHaveAttribute(
    "content",
    "no-referrer",
  );
  // No phone or email anywhere on the page.
  const text = await guest.locator("body").innerText();
  expect(text).not.toContain("98765");
  expect(text).not.toContain("sharma@example.com");
  expect(
    await guest.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);

  // Organisers now see "Link opened".
  const after = (
    await (await page.request.get(`/api/v1/guests/${household.id}`)).json()
  ).data;
  expect(after.inviteStatus).toBe("OPENED");
  expect(after.firstOpenedAt).not.toBeNull();
  await page.goto(`/guests/${household.id}`);
  await expect(page.getByText("Link opened").first()).toBeVisible();

  // A wrong or replaced link says so, without saying more.
  await guest.goto(`/i/${"A".repeat(43)}`);
  await expect(
    guest.getByRole("heading", { name: "This invitation link isn't valid" }),
  ).toBeVisible();
  const renewed = await page.request.post(
    `/api/v1/guests/${household.id}/token`,
    { headers: csrf },
  );
  expect(renewed.status()).toBe(200);
  await guest.goto(link);
  await expect(
    guest.getByRole("heading", { name: "This invitation link isn't valid" }),
  ).toBeVisible();
  await guestContext.close();
});

test("the public API returns the invitation, never contact details, and is rate limited", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const weddingId = await seedOtherWedding();
  const admin = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: ownVisitor(),
  });
  const email = `invitations.api.${randomBytes(3).toString("hex")}@example.com`;
  const token = await seedInvite({
    email,
    role: "ADMIN",
    weddingId,
    name: "L",
  });
  expect(
    (
      await admin.post(`/api/v1/auth/signup?invite=${token}`, {
        headers: csrf,
        data: { name: "L", email, password: "e2e-invite-password" },
      })
    ).status(),
  ).toBe(201);
  const pelli = (
    await (
      await admin.post("/api/v1/events", {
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
  const household = (
    await (
      await admin.post("/api/v1/guests", {
        headers: csrf,
        data: {
          name: "Rao family",
          phone: "9876500009",
          email: "rao@example.com",
          side: "BRIDE",
          allowedCount: 2,
          invitedEventIds: [pelli],
        },
      })
    ).json()
  ).data;
  const path = `/api/v1/public${new URL(household.inviteUrl).pathname}`;

  // Anyone with the link, no cookie.
  const visitor = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: ownVisitor(),
  });
  const res = await visitor.get(path);
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
  const body = await res.json();
  expect(body.data).toMatchObject({
    household: { name: "Rao family", allowedCount: 2 },
    events: [{ name: "Pelli" }],
    preview: false,
  });
  const raw = JSON.stringify(body);
  expect(raw).not.toContain("9876500009");
  expect(raw).not.toContain("rao@example.com");
  expect((await visitor.get("/api/v1/public/i/nope")).status()).toBe(404);

  // 30 a minute per IP, then 429 with Retry-After.
  let last = 200;
  for (let i = 0; i < 30 && last !== 429; i++) {
    last = (await visitor.get(path)).status();
  }
  expect(last).toBe(429);
  const limited = await visitor.get(path);
  expect(limited.status()).toBe(429);
  expect(Number(limited.headers()["retry-after"])).toBeGreaterThan(0);
  await visitor.dispose();
  await admin.dispose();
});

test("a household answers per event on a phone; Admins hear about it; answers close at the cutoff", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const weddingId = await seedOtherWedding();
  const email = `rsvp.${randomBytes(3).toString("hex")}@example.com`;
  const token = await seedInvite({
    email,
    role: "ADMIN",
    weddingId,
    name: "Likhitha",
  });
  await page.setExtraHTTPHeaders(ownVisitor());
  expect(
    (
      await page.request.post(`/api/v1/auth/signup?invite=${token}`, {
        headers: csrf,
        data: { name: "Likhitha", email, password: "e2e-rsvp-password" },
      })
    ).status(),
  ).toBe(201);
  const event = async (name: string, date: string) =>
    (
      await (
        await page.request.post("/api/v1/events", {
          headers: csrf,
          data: {
            name,
            startAt: `${date}T19:00:00+05:30`,
            endAt: `${date}T23:00:00+05:30`,
            venue: { name: "Hall", address: "Road" },
          },
        })
      ).json()
    ).data.id as string;
  const sangeet = await event("Sangeet", "2028-02-29");
  const pelli = await event("Pelli", "2028-03-01");
  const household = (
    await (
      await page.request.post("/api/v1/guests", {
        headers: csrf,
        data: {
          name: "Sharma family",
          phone: "9876511199",
          email: "sharma@example.com",
          side: "GROOM",
          allowedCount: 4,
          invitedEventIds: [sangeet, pelli],
        },
      })
    ).json()
  ).data;
  const link = new URL(household.inviteUrl).pathname;

  // The Admin's preview can't answer for them.
  await page.goto(link);
  await expect(
    page.getByRole("button", { name: "Attending", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Not answered yet. The household answers here.").first(),
  ).toBeVisible();

  // The household, on a phone.
  const guestContext = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
    extraHTTPHeaders: ownVisitor(),
  });
  const guest = await guestContext.newPage();
  await guest.goto(link);
  const pelliCard = guest.getByRole("group", {
    name: "Will your family attend Pelli?",
  });
  const sangeetCard = guest.getByRole("group", {
    name: "Will your family attend Sangeet?",
  });
  await expect(
    guest.getByRole("button", { name: "Choose your answers above" }),
  ).toBeDisabled();
  await pelliCard
    .getByRole("button", { name: "Attending", exact: true })
    .click();
  await expect(pelliCard.getByText("Coming: 4 of 4")).toBeVisible();
  await expect(
    pelliCard.getByRole("button", { name: "One more for Pelli" }),
  ).toBeDisabled();
  await pelliCard.getByRole("button", { name: "One fewer for Pelli" }).click();
  await expect(pelliCard.getByText("Coming: 3 of 4")).toBeVisible();
  await sangeetCard.getByRole("button", { name: "Not attending" }).click();
  await expect(guest.getByText("2 of 2 events answered")).toBeVisible();
  expect(
    await guest.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await guest.getByRole("button", { name: "Save my answers" }).click();
  await expect(
    guest.getByText(/Thank you! Your answers are saved/),
  ).toBeVisible();
  await expect(
    guest.getByRole("button", { name: "Answers saved" }),
  ).toBeDisabled();

  // Reopening shows the answers; changing one works.
  await guest.reload();
  await expect(
    pelliCard.getByRole("button", { name: "Attending", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(pelliCard.getByText("Coming: 3 of 4")).toBeVisible();
  await pelliCard.getByRole("button", { name: "One more for Pelli" }).click();
  await guest.getByRole("button", { name: "Save my answers" }).click();
  await expect(guest.getByText(/Your answers are saved/)).toBeVisible();

  // The Admin sees the answers, a notice, and an Activity line.
  await page.goto(`/guests/${household.id}`);
  await expect(page.getByText("4 people")).toHaveCount(2);
  await expect(page.getByText("Attending").first()).toBeVisible();
  await expect(page.getByText("Not attending").first()).toBeVisible();
  // No reminders once every event is answered.
  await expect(
    page.getByRole("button", { name: "Remind by email" }),
  ).toHaveCount(0);
  const notices = (
    await (await page.request.get("/api/v1/notifications")).json()
  ).data.map((n: { title: string }) => n.title);
  expect(notices).toContain("Sharma family answered");
  expect(notices).toContain("Sharma family changed their RSVP");
  const activity = (
    await (await page.request.get("/api/v1/activity")).json()
  ).data.map((entry: { summary: string }) => entry.summary);
  expect(activity).toContain(
    "Sharma family changed their answer: coming to 'Pelli' (4 people)",
  );

  // The dashboard's RSVP summary counts them.
  await page.goto("/dashboard");
  await expect(page.getByText("4 attending")).toBeVisible();
  await expect(page.getByText("Replied")).toBeVisible();

  // Too many people, through the API: refused.
  const tooMany = await guest.request.put(`/api/v1/public${link}/rsvp`, {
    headers: csrf,
    data: { responses: [{ eventId: pelli, status: "ATTENDING", count: 9 }] },
  });
  expect(tooMany.status()).toBe(400);
  expect((await tooMany.json()).error.code).toBe("COUNT_EXCEEDS_ALLOWED");

  // After the cutoff, answers are read-only.
  expect(
    (
      await page.request.patch("/api/v1/wedding", {
        headers: csrf,
        data: { rsvpCutoff: "2026-01-01" },
      })
    ).status(),
  ).toBe(200);
  await guest.reload();
  await expect(
    guest.getByText(/Answers closed on 1 January 2026/),
  ).toBeVisible();
  await expect(
    guest.getByRole("button", { name: "Attending", exact: true }),
  ).toHaveCount(0);
  await expect(guest.getByText("Attending, 4 people")).toBeVisible();
  const closed = await guest.request.put(`/api/v1/public${link}/rsvp`, {
    headers: csrf,
    data: {
      responses: [{ eventId: pelli, status: "NOT_ATTENDING", count: 0 }],
    },
  });
  expect(closed.status()).toBe(409);
  expect((await closed.json()).error.code).toBe("RSVP_CLOSED");
  await guestContext.close();
});
