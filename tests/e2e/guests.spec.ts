import { randomBytes } from "node:crypto";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// Guests API (PRD "Guests, invitations and RSVP"; API Design "Guests";
// decision 80): who may do what, the duplicate-phone check, filters, bulk
// events, stats, new links, and deleting an event.
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

test("organisers manage households through the API", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  const join = async (role: "ADMIN" | "MANAGER", name: string) => {
    const request = await playwright.request.newContext({ baseURL });
    const email = `guests.${role.toLowerCase()}.${tag}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: { ...csrf, ...ownVisitor() },
      data: { name, email, password: "e2e-guests-password" },
    });
    expect(res.status()).toBe(201);
    return request;
  };
  const admin = await join("ADMIN", "Likhitha");
  const manager = await join("MANAGER", "Priya");
  const anon = await playwright.request.newContext({ baseURL });

  const event = async (name: string, day: string) =>
    (
      await (
        await admin.post("/api/v1/events", {
          headers: csrf,
          data: {
            name,
            startAt: `2028-01-${day}T10:00:00+05:30`,
            endAt: `2028-01-${day}T14:00:00+05:30`,
            venue: { name: "Hall", address: "Road" },
          },
        })
      ).json()
    ).data.id as string;
  const haldi = await event("Haldi", "26");
  const pelli = await event("Pelli", "28");

  // A Manager adds a household; the link and Pending answers come with it.
  const add = (request: APIRequestContext, data: object) =>
    request.post("/api/v1/guests", { headers: csrf, data });
  const sharma = {
    name: "Ramesh Sharma family",
    phone: "98765 43210",
    email: "ramesh@example.com",
    side: "GROOM",
    allowedCount: 4,
    invitedEventIds: [haldi, pelli],
  };
  const created = await add(manager, sharma);
  expect(created.status()).toBe(201);
  const household = (await created.json()).data;
  expect(household).toMatchObject({
    phone: "+919876543210",
    inviteStatus: "NOT_SENT",
    rsvp: [
      { eventId: haldi, status: "PENDING" },
      { eventId: pelli, status: "PENDING" },
    ],
  });
  expect(household.inviteUrl).toMatch(/\/i\/[\w-]{43}$/);

  // The same phone again: 409 with the existing household.
  const again = await add(admin, {
    ...sharma,
    name: "Sharma again",
    phone: "+91 98765-43210",
  });
  expect(again.status()).toBe(409);
  expect((await again.json()).error).toMatchObject({
    code: "PHONE_EXISTS",
    details: { guestId: household.id },
  });
  expect((await add(admin, { ...sharma, phone: "123" })).status()).toBe(400);
  // No CSRF header, no login, a photographer-free API: refused.
  expect((await admin.post("/api/v1/guests", { data: sharma })).status()).toBe(
    403,
  );
  expect((await anon.get("/api/v1/guests")).status()).toBe(401);

  const rao = (
    await (
      await add(admin, {
        name: "Rao family",
        phone: "99000 11111",
        side: "BRIDE",
        allowedCount: 2,
        invitedEventIds: [pelli],
      })
    ).json()
  ).data;

  // Search and filters.
  const names = async (query: string) =>
    (await (await manager.get(`/api/v1/guests${query}`)).json()).data.map(
      (g: { name: string }) => g.name,
    );
  expect(await names("")).toEqual(["Ramesh Sharma family", "Rao family"]);
  expect(await names("?q=rao")).toEqual(["Rao family"]);
  expect(await names("?side=GROOM")).toEqual(["Ramesh Sharma family"]);
  expect(await names(`?eventId=${haldi}`)).toEqual(["Ramesh Sharma family"]);
  expect(await names("?noEmail=true")).toEqual(["Rao family"]);
  expect((await manager.get("/api/v1/guests?rsvp=PENDING")).status()).toBe(400);

  // Bulk: invite both to Haldi.
  const bulk = await manager.post("/api/v1/guests/bulk-events", {
    headers: csrf,
    data: { guestIds: [household.id, rao.id], add: [haldi] },
  });
  expect((await bulk.json()).data).toEqual({ updated: 1, skipped: 0 });

  const stats = (await (await manager.get("/api/v1/guests/stats")).json()).data;
  expect(stats).toMatchObject({
    households: 2,
    people: 6,
    bySide: { BRIDE: { households: 1 }, GROOM: { households: 1 } },
  });

  // A Manager edits; only an Admin makes a new link or deletes.
  const edited = await manager.patch(`/api/v1/guests/${rao.id}`, {
    headers: csrf,
    data: { allowedCount: 3, notes: "Vegetarian" },
  });
  expect((await edited.json()).data.allowedCount).toBe(3);
  expect(
    (
      await manager.post(`/api/v1/guests/${rao.id}/token`, { headers: csrf })
    ).status(),
  ).toBe(403);
  expect(
    (
      await manager.delete(`/api/v1/guests/${rao.id}`, { headers: csrf })
    ).status(),
  ).toBe(403);
  const renewed = await admin.post(`/api/v1/guests/${rao.id}/token`, {
    headers: csrf,
  });
  expect((await renewed.json()).data.inviteUrl).not.toBe(rao.inviteUrl);

  // Deleting Haldi: the delete check counts 2 households; then it's gone
  // from their invitations.
  const check = await admin.get(`/api/v1/events/${haldi}/delete-check`);
  expect((await check.json()).data.willUnlink.guests).toBe(2);
  expect(
    (await admin.delete(`/api/v1/events/${haldi}`, { headers: csrf })).status(),
  ).toBe(204);
  const after = (
    await (await admin.get(`/api/v1/guests/${household.id}`)).json()
  ).data;
  expect(after.invitedEvents.map((e: { name: string }) => e.name)).toEqual([
    "Pelli",
  ]);

  expect(
    (
      await admin.delete(`/api/v1/guests/${rao.id}`, { headers: csrf })
    ).status(),
  ).toBe(204);
  expect((await admin.get(`/api/v1/guests/${rao.id}`)).status()).toBe(404);
  for (const c of [admin, manager, anon]) await c.dispose();
});

test("an Admin adds, finds, bulk-invites, edits and deletes households on a phone", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 800 });
  // The seeded "other" wedding is on 1 March 2028.
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  const email = `guests.ui.${tag}@example.com`;
  const token = await seedInvite({
    email,
    role: "ADMIN",
    weddingId,
    name: "Likhitha",
  });
  const signedUp = await page.request.post(
    `/api/v1/auth/signup?invite=${token}`,
    {
      headers: { ...csrf, ...ownVisitor() },
      data: { name: "Likhitha", email, password: "e2e-guests-password" },
    },
  );
  expect(signedUp.status()).toBe(201);
  const event = async (name: string, date: string) =>
    (
      await (
        await page.request.post("/api/v1/events", {
          headers: csrf,
          data: {
            name,
            startAt: `${date}T10:00:00+05:30`,
            endAt: `${date}T14:00:00+05:30`,
            venue: { name: "Hall", address: "Road" },
          },
        })
      ).json()
    ).data.id as string;
  await event("Sangeet", "2028-02-28");
  await event("Pelli", "2028-03-01");

  // Empty list, then the form: the wedding-day event (Pelli) is ticked.
  await page.goto("/guests");
  await expect(page.getByText("No guests yet")).toBeVisible();
  await page.getByRole("link", { name: "Add household" }).first().click();
  await expect(page.getByRole("checkbox", { name: /Pelli/ })).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: /Sangeet/ }),
  ).not.toBeChecked();

  // Missing side and a bad phone are named on their fields.
  await page.getByLabel("Household name").fill("Ramesh Sharma family");
  await page.getByLabel("Phone").fill("12345");
  await page.getByRole("button", { name: "Add household" }).click();
  await expect(
    page.getByText("Enter a phone number like 98765 43210"),
  ).toBeVisible();
  await page.getByLabel("Phone").fill("98765 43210");
  await page.getByLabel("Side").selectOption("GROOM");
  await page.getByLabel("People invited").selectOption("4");
  await page.getByRole("button", { name: "Add household" }).click();
  await expect(page).toHaveURL(/\/guests\/[0-9a-f]{24}$/);
  await expect(
    page.getByRole("heading", { name: "Ramesh Sharma family" }),
  ).toBeVisible();
  await expect(page.getByText("4 people")).toBeVisible();
  await expect(page.getByText(/\/i\/[\w-]{43}/)).toBeVisible();

  // The same phone again points to the household that has it.
  await page.goto("/guests/new");
  await page.getByLabel("Household name").fill("Sharma again");
  await page.getByLabel("Phone").fill("+91 98765-43210");
  await page.getByLabel("Side").selectOption("BRIDE");
  await page.getByRole("button", { name: "Add household" }).click();
  await expect(
    page.getByText("A household with this phone is already on the list"),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open that household" }),
  ).toBeVisible();

  // A second household, then the list: search and bulk invite.
  await page.getByLabel("Household name").fill("Rao family");
  await page.getByLabel("Phone").fill("99000 11111");
  await page.getByRole("button", { name: "Add household" }).click();
  await expect(page).toHaveURL(/\/guests\/[0-9a-f]{24}$/);

  await page.goto("/guests?q=rao");
  const list = page.getByRole("region", { name: "Guest list" });
  await expect(list.getByText("Rao family")).toBeVisible();
  await expect(list.getByText("Ramesh Sharma family")).toHaveCount(0);

  await page.goto("/guests");
  await list.getByRole("checkbox", { name: "Select all on this page" }).check();
  await page
    .getByLabel("Event", { exact: true })
    .selectOption({ label: "Sangeet" });
  await page.getByRole("button", { name: "Invite to event" }).click();
  await expect(
    page.getByText("Invited 2 households to Sangeet."),
  ).toBeVisible();
  await page.goto(
    "/guests?eventId=" +
      (await page.request
        .get("/api/v1/guests")
        .then((r) => r.json())
        .then(
          (b) =>
            b.data[0].invitedEvents.find(
              (e: { name: string }) => e.name === "Sangeet",
            ).id,
        )),
  );
  await expect(list.getByRole("link")).toHaveCount(2);
  // Nothing on a 360 px phone is wider than the screen.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);

  // Edit, then delete.
  await list.getByRole("link", { name: /Rao family/ }).click();
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Email (optional)").fill("rao@example.com");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("rao@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Delete household" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/guests$/);
  await expect(list.getByText("Rao family")).toHaveCount(0);

  // The dashboard counts them, and "Add guests" is done.
  await page.goto("/dashboard");
  await expect(page.getByText("1 household added")).toBeVisible();
  await expect(
    page.getByText("household · 4 people", { exact: true }),
  ).toBeVisible();
});

test("an Admin imports households from a CSV on a phone and downloads Excel", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 800 });
  // The seeded "other" wedding is on 1 March 2028.
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  const signUp = async (
    request: APIRequestContext,
    role: "ADMIN" | "MANAGER",
    name: string,
  ) => {
    const email = `guests.import.${role.toLowerCase()}.${tag}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: { ...csrf, ...ownVisitor() },
      data: { name, email, password: "e2e-guests-password" },
    });
    expect(res.status()).toBe(201);
  };
  await signUp(page.request, "ADMIN", "Likhitha");
  for (const [name, date] of [
    ["Haldi", "2028-02-28"],
    ["Pelli", "2028-03-01"],
  ]) {
    const res = await page.request.post("/api/v1/events", {
      headers: csrf,
      data: {
        name,
        startAt: `${date}T10:00:00+05:30`,
        endAt: `${date}T14:00:00+05:30`,
        venue: { name: "Hall", address: "Road" },
      },
    });
    expect(res.status()).toBe(201);
  }
  const kapoor = await page.request.post("/api/v1/guests", {
    headers: csrf,
    data: {
      name: "Kapoor family",
      phone: "9876500001",
      side: "BRIDE",
      allowedCount: 2,
      invitedEventIds: [
        (await (await page.request.get("/api/v1/events")).json()).data[0].id,
      ],
    },
  });
  expect(kapoor.status()).toBe(201);

  await page.goto("/guests");
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await expect(page).toHaveURL(/\/guests\/import$/);

  // A file that isn't Excel or CSV is refused before anything is read.
  await page.getByLabel("Excel or CSV file").setInputFiles({
    name: "guests.xls",
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from("not a spreadsheet"),
  });
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(
    page.getByText(/Choose an Excel \(\.xlsx\) or CSV file/),
  ).toBeVisible();

  const csv = [
    "Name,Phone,Side,People,Events",
    'Ramesh Sharma family,98765 43210,Groom,4,"Haldi, Pelli"',
    "Iyer family,+91 91234 56780,Bride's side,3,",
    "Kapoor parivar,98765 00001,Bride,5,Pelli",
    "Broken row,12345,Both,2,Mehndi",
  ].join("\r\n");
  await page.getByLabel("Excel or CSV file").setInputFiles({
    name: "guests.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Check the file" }).click();

  const counts = page.getByRole("definition");
  await expect(page.getByText("Checked guests.csv")).toBeVisible();
  await expect(counts.nth(0)).toHaveText("2");
  await expect(counts.nth(1)).toHaveText("1");
  await expect(counts.nth(2)).toHaveText("1");
  await expect(page.getByText("Row 5 · Broken row")).toBeVisible();
  await expect(
    page.getByText("Phone: Enter a phone number like 98765 43210"),
  ).toBeVisible();
  await expect(
    page.getByText(/Events: No event called “Mehndi”/),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Kapoor family" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import 2 households" }),
  ).toBeVisible();
  await page.getByRole("radio", { name: /Update them/ }).check();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Import 3 households" }).click();
  await expect(
    page.getByText("Added 2 households. Updated 1 household."),
  ).toBeVisible();

  await page.getByRole("link", { name: "Go to the guest list" }).click();
  const list = page.getByRole("region", { name: "Guest list" });
  await expect(list.getByRole("link")).toHaveCount(3);
  await expect(list.getByText("Kapoor parivar")).toBeVisible();
  // No events in the file: the wedding-day event.
  await expect(
    list.getByRole("link", { name: /Iyer family/ }).getByText("Pelli"),
  ).toBeVisible();

  // Download Excel carries the filters on screen.
  await page.goto("/guests?side=BRIDE");
  const href = await page
    .getByRole("link", { name: "Download Excel" })
    .getAttribute("href");
  expect(href).toBe("/api/v1/guests/export?side=BRIDE&format=xlsx");
  const file = await page.request.get(href!);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("spreadsheetml");
  expect(file.headers()["content-disposition"]).toMatch(
    /attachment; filename="guests-\d{4}-\d{2}-\d{2}\.xlsx"/,
  );
  expect((await file.body()).subarray(0, 2).toString()).toBe("PK");

  // Activity names the import and links to the list.
  await page.goto("/activity");
  await expect(
    page.getByRole("link", {
      name: /imported a guest spreadsheet: 2 households added, 1 updated/,
    }),
  ).toHaveAttribute("href", "/guests");

  // A Manager can download but not import.
  const manager = await playwright.request.newContext({ baseURL });
  await signUp(manager, "MANAGER", "Priya");
  expect(
    (await manager.get("/api/v1/guests/export?format=xlsx")).status(),
  ).toBe(200);
  const refused = await manager.post("/api/v1/guests/import/preview", {
    headers: csrf,
    multipart: {
      file: { name: "g.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
    },
  });
  expect(refused.status()).toBe(403);
  expect(
    (
      await manager.post("/api/v1/guests/import/commit", {
        headers: csrf,
        data: { rows: [] },
      })
    ).status(),
  ).toBe(403);
  await manager.dispose();
});
