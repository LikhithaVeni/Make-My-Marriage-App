import { randomBytes } from "node:crypto";

import { type APIRequestContext, expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// QA of Guests beyond the main paths in guests.spec.ts: other weddings,
// bad input, paging past 50, what a Manager sees, new links, deleted
// events, and import edge cases (PRD "Guests, invitations and RSVP"; API
// Design "Guests"; decisions 80–81).
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

type Requests = {
  request: { newContext: (o: object) => Promise<APIRequestContext> };
};

/** Signs someone up into a wedding through an invite; the context keeps the cookie. */
async function join(
  request: APIRequestContext,
  weddingId: Awaited<ReturnType<typeof seedOtherWedding>>,
  role: "ADMIN" | "MANAGER",
  name: string,
) {
  const email = `qa.guests.${role.toLowerCase()}.${randomBytes(4).toString("hex")}@example.com`;
  const token = await seedInvite({ email, role, weddingId, name });
  const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
    headers: { ...csrf, ...ownVisitor() },
    data: { name, email, password: "e2e-qa-guests-password" },
  });
  expect(res.status()).toBe(201);
}

async function newWedding(playwright: Requests, baseURL?: string) {
  const weddingId = await seedOtherWedding();
  const admin = await playwright.request.newContext({ baseURL });
  await join(admin, weddingId, "ADMIN", "Likhitha");
  return { weddingId, admin };
}

async function addEvent(
  request: APIRequestContext,
  name: string,
  date = "2028-03-01",
) {
  const res = await request.post("/api/v1/events", {
    headers: csrf,
    data: {
      name,
      startAt: `${date}T10:00:00+05:30`,
      endAt: `${date}T14:00:00+05:30`,
      venue: { name: "Hall", address: "Road" },
    },
  });
  expect(res.status()).toBe(201);
  return (await res.json()).data.id as string;
}

async function addGuest(
  request: APIRequestContext,
  data: Record<string, unknown>,
) {
  const res = await request.post("/api/v1/guests", { headers: csrf, data });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data as { id: string; inviteUrl: string };
}

test("another wedding's households can't be seen or changed", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const ours = await newWedding(playwright, baseURL);
  const theirs = await newWedding(playwright, baseURL);
  const ourEvent = await addEvent(ours.admin, "Pelli");
  const theirEvent = await addEvent(theirs.admin, "Sangeet");
  const phone = "9876511111";
  const theirGuest = await addGuest(theirs.admin, {
    name: "Their family",
    phone,
    side: "BRIDE",
    allowedCount: 2,
    invitedEventIds: [theirEvent],
  });

  // The same phone is fine in another wedding.
  const ourGuest = await addGuest(ours.admin, {
    name: "Our family",
    phone,
    side: "GROOM",
    allowedCount: 3,
    invitedEventIds: [ourEvent],
  });

  const a = ours.admin;
  const path = `/api/v1/guests/${theirGuest.id}`;
  expect((await a.get(path)).status()).toBe(404);
  expect(
    (
      await a.patch(path, { headers: csrf, data: { allowedCount: 5 } })
    ).status(),
  ).toBe(404);
  expect((await a.post(`${path}/token`, { headers: csrf })).status()).toBe(404);
  expect((await a.delete(path, { headers: csrf })).status()).toBe(404);

  // Their event can't be used here, in a form, in bulk or in an import.
  const withTheirEvent = await a.post("/api/v1/guests", {
    headers: csrf,
    data: {
      name: "Mixed",
      phone: "9876511112",
      side: "BRIDE",
      allowedCount: 1,
      invitedEventIds: [theirEvent],
    },
  });
  expect(withTheirEvent.status()).toBe(400);
  expect(
    (
      await a.post("/api/v1/guests/bulk-events", {
        headers: csrf,
        data: { guestIds: [ourGuest.id], add: [theirEvent] },
      })
    ).status(),
  ).toBe(400);
  const imported = await a.post("/api/v1/guests/import/commit", {
    headers: csrf,
    data: {
      rows: [
        {
          name: "Mixed",
          phone: "9876511113",
          side: "BRIDE",
          allowedCount: 1,
          invitedEventIds: [theirEvent],
        },
      ],
    },
  });
  expect(imported.status()).toBe(400);

  // Bulk with their household's id changes nothing of theirs.
  const bulk = await a.post("/api/v1/guests/bulk-events", {
    headers: csrf,
    data: { guestIds: [theirGuest.id], add: [ourEvent] },
  });
  expect((await bulk.json()).data).toEqual({ updated: 0, skipped: 0 });
  const theirs1 = (await (await theirs.admin.get(path)).json()).data;
  expect(theirs1).toMatchObject({ name: "Their family", allowedCount: 2 });
  expect(theirs1.invitedEvents).toEqual([{ id: theirEvent, name: "Sangeet" }]);

  // Lists, stats, export and the import's duplicate check see only ours.
  const list = (await (await a.get("/api/v1/guests")).json()).data;
  expect(list.map((g: { name: string }) => g.name)).toEqual(["Our family"]);
  const stats = (await (await a.get("/api/v1/guests/stats")).json()).data;
  expect(stats.households).toBe(1);
  const file = await a.get("/api/v1/guests/export?format=xlsx");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await file.body()) as unknown as ArrayBuffer);
  const names = book.worksheets[0]!.getColumn(1).values.slice(2);
  expect(names).toEqual(["Our family"]);
  const preview = await a.post("/api/v1/guests/import/preview", {
    headers: csrf,
    multipart: {
      file: {
        name: "g.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "Name,Phone,Side,People\nSomeone,9876511111,Bride,2\nNew,9876511114,Bride,2\n",
        ),
      },
    },
  });
  const rows = (await preview.json()).data.rows;
  expect(rows[0]).toMatchObject({
    status: "duplicate",
    existing: { id: ourGuest.id },
  });
  expect(rows[1].status).toBe("valid");

  await ours.admin.dispose();
  await theirs.admin.dispose();
});

test("the API refuses bad input and says which field", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { admin } = await newWedding(playwright, baseURL);
  const event = await addEvent(admin, "Pelli");
  const good = {
    name: "Sharma family",
    phone: "9876522221",
    side: "GROOM",
    allowedCount: 4,
    invitedEventIds: [event],
  };
  const fields = async (data: Record<string, unknown>) => {
    const res = await admin.post("/api/v1/guests", { headers: csrf, data });
    expect(res.status()).toBe(400);
    return Object.keys((await res.json()).error.details.fields);
  };
  expect(await fields({ ...good, name: "x".repeat(101) })).toEqual(["name"]);
  expect(await fields({ ...good, allowedCount: 21 })).toEqual(["allowedCount"]);
  expect(await fields({ ...good, allowedCount: 2.5 })).toEqual([
    "allowedCount",
  ]);
  expect(await fields({ ...good, allowedCount: "4" })).toEqual([
    "allowedCount",
  ]);
  expect(await fields({ ...good, email: "not-an-email" })).toEqual(["email"]);
  expect(await fields({ ...good, notes: "n".repeat(2001) })).toEqual(["notes"]);
  expect(await fields({ ...good, side: "BOTH" })).toEqual(["side"]);
  expect(await fields({ ...good, phone: "+44 12" })).toEqual(["phone"]);
  expect(await fields({ ...good, invitedEventIds: [] })).toEqual([
    "invitedEventIds",
  ]);

  // A script in a name is kept as text.
  const script = await addGuest(admin, {
    ...good,
    name: '<script>alert("x")</script> family',
  });
  expect(
    (await (await admin.get(`/api/v1/guests/${script.id}`)).json()).data.name,
  ).toBe('<script>alert("x")</script> family');

  // Editing: nothing to change, an unknown id, a bad id, a clash.
  const id = script.id;
  expect(
    (
      await admin.patch(`/api/v1/guests/${id}`, { headers: csrf, data: {} })
    ).status(),
  ).toBe(400);
  for (const bad of ["66d200000000000000000099", "not-an-id"]) {
    expect((await admin.get(`/api/v1/guests/${bad}`)).status()).toBe(404);
  }
  await addGuest(admin, { ...good, name: "Rao family", phone: "9876522222" });
  const clash = await admin.patch(`/api/v1/guests/${id}`, {
    headers: csrf,
    data: { phone: "98765 22222" },
  });
  expect(clash.status()).toBe(409);
  expect((await clash.json()).error.code).toBe("PHONE_EXISTS");

  // Clearing the email is allowed; the list's filter then finds it.
  await admin.patch(`/api/v1/guests/${id}`, {
    headers: csrf,
    data: { email: "a@example.com" },
  });
  await admin.patch(`/api/v1/guests/${id}`, {
    headers: csrf,
    data: { email: "" },
  });
  const noEmail = (
    await (await admin.get("/api/v1/guests?noEmail=true")).json()
  ).data;
  expect(noEmail).toHaveLength(2);

  // Bulk: too many ids, the same event added and removed, unknown fields.
  const bulk = (data: Record<string, unknown>) =>
    admin.post("/api/v1/guests/bulk-events", { headers: csrf, data });
  expect(
    (
      await bulk({
        guestIds: Array.from({ length: 1501 }, () => id),
        add: [event],
      })
    ).status(),
  ).toBe(400);
  expect(
    (await bulk({ guestIds: [id], add: [event], remove: [event] })).status(),
  ).toBe(400);
  expect(
    (await bulk({ guestIds: [id], add: [event], extra: true })).status(),
  ).toBe(400);
  // Taking off the only event is skipped, not done.
  expect(
    (await (await bulk({ guestIds: [id], remove: [event] })).json()).data,
  ).toEqual({ updated: 0, skipped: 1 });

  // Filters and export: a bad cursor, an unknown format.
  expect((await admin.get("/api/v1/guests?cursor=bogus")).status()).toBe(400);
  expect((await admin.get("/api/v1/guests?limit=500")).status()).toBe(400);
  expect((await admin.get("/api/v1/guests/export?format=pdf")).status()).toBe(
    400,
  );
  // Preview without a file, and without the CSRF header.
  expect(
    (
      await admin.post("/api/v1/guests/import/preview", {
        headers: csrf,
        multipart: { note: "no file" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await admin.post("/api/v1/guests/import/preview", {
        multipart: {
          file: {
            name: "g.csv",
            mimeType: "text/csv",
            buffer: Buffer.from("a"),
          },
        },
      })
    ).status(),
  ).toBe(403);
  await admin.dispose();
});

test("the list pages 50 at a time, and odd filters in the address are explained", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 800 });
  const weddingId = await seedOtherWedding();
  await join(page.request, weddingId, "ADMIN", "Likhitha");
  const event = await addEvent(page.request, "Pelli");
  // 55 households in one import.
  const rows = Array.from({ length: 55 }, (_, i) => ({
    name: `Family ${String(i + 1).padStart(2, "0")}`,
    phone: `98765${String(30000 + i)}`,
    side: i % 2 ? "BRIDE" : "GROOM",
    allowedCount: 2,
    invitedEventIds: [event],
  }));
  const saved = await page.request.post("/api/v1/guests/import/commit", {
    headers: csrf,
    data: { rows },
  });
  expect((await saved.json()).data).toEqual({
    created: 55,
    updated: 0,
    skipped: 0,
  });

  // API: 50, then the last 5, with no repeats.
  const first = await (await page.request.get("/api/v1/guests")).json();
  expect(first.data).toHaveLength(50);
  const second = await (
    await page.request.get(`/api/v1/guests?cursor=${first.page.nextCursor}`)
  ).json();
  expect(second.data.map((g: { name: string }) => g.name)).toEqual([
    "Family 51",
    "Family 52",
    "Family 53",
    "Family 54",
    "Family 55",
  ]);
  expect(second.page.nextCursor).toBeNull();

  // The screen: totals, 50 rows, Next page keeps the filter.
  await page.goto("/guests?side=GROOM");
  const list = page.getByRole("region", { name: "Guest list" });
  await expect(list.getByRole("link")).toHaveCount(28);
  await expect(page.getByRole("link", { name: "Next page" })).toHaveCount(0);
  await page.goto("/guests");
  await expect(page.getByLabel("Totals")).toContainText("55");
  await expect(list.getByRole("link")).toHaveCount(50);
  // Select all on this page selects only the 50 shown.
  await list.getByRole("checkbox", { name: "Select all on this page" }).check();
  await expect(page.getByText("50 households selected")).toBeVisible();
  await list
    .getByRole("checkbox", { name: "Select all on this page" })
    .uncheck();
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(list.getByRole("link")).toHaveCount(5);
  await expect(list.getByText("Family 55")).toBeVisible();

  // An RSVP filter without an event, and nonsense in the address.
  await page.goto("/guests?rsvp=PENDING");
  await expect(
    page.getByText(
      "Choose an event to filter by RSVP; all households are shown.",
    ),
  ).toBeVisible();
  await page.goto("/guests?side=NEITHER");
  await expect(
    page.getByText(/filters in the address weren't recognised/),
  ).toBeVisible();
  await page.goto("/guests?q=zzzz-nobody");
  await expect(page.getByText("No households match")).toBeVisible();
  // Searching by part of a phone number.
  await page.goto("/guests?q=30054");
  await expect(list.getByRole("link")).toHaveCount(1);
  await expect(list.getByText("Family 55")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("a Manager can download but not import, delete or renew links; an Admin renews one", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const weddingId = await seedOtherWedding();
  await join(page.request, weddingId, "ADMIN", "Likhitha");
  const pelli = await addEvent(page.request, "Pelli");
  const haldi = await addEvent(page.request, "Haldi", "2028-02-28");
  const household = await addGuest(page.request, {
    name: "Kapoor family",
    phone: "9876544441",
    side: "BRIDE",
    allowedCount: 2,
    invitedEventIds: [haldi],
  });
  await addGuest(page.request, {
    name: "Iyer family",
    phone: "9876544442",
    side: "GROOM",
    allowedCount: 2,
    invitedEventIds: [pelli],
  });

  // The Manager, on a phone.
  const managerContext = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
  });
  const manager = await managerContext.newPage();
  await join(manager.request, weddingId, "MANAGER", "Priya");
  await manager.goto("/guests");
  await expect(
    manager.getByRole("link", { name: "Add household" }),
  ).toBeVisible();
  await expect(
    manager.getByRole("link", { name: "Download Excel" }),
  ).toBeVisible();
  await expect(manager.getByRole("link", { name: "Import" })).toHaveCount(0);
  await manager.goto("/guests/import");
  await expect(manager).toHaveURL(/\/dashboard$/);
  await manager.goto(`/guests/${household.id}`);
  await expect(
    manager.getByRole("button", { name: "Copy link" }),
  ).toBeVisible();
  await expect(
    manager.getByRole("button", { name: "Make a new link" }),
  ).toHaveCount(0);
  await expect(
    manager.getByRole("button", { name: "Delete household" }),
  ).toHaveCount(0);
  expect(
    (
      await manager.request.delete(`/api/v1/guests/${household.id}`, {
        headers: csrf,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await manager.request.post(`/api/v1/guests/${household.id}/token`, {
        headers: csrf,
      })
    ).status(),
  ).toBe(403);
  // A Manager can still edit and bulk-invite.
  await manager.getByRole("link", { name: "Edit" }).click();
  await manager.getByLabel("People invited").selectOption("3");
  await manager.getByRole("button", { name: "Save changes" }).click();
  await expect(manager).toHaveURL(new RegExp(`/guests/${household.id}$`));
  await expect(manager.getByText("3 people").first()).toBeVisible();
  await managerContext.close();

  // The Admin: Cancel keeps the link, Make new link replaces it.
  await page.goto(`/guests/${household.id}`);
  const oldLink = household.inviteUrl;
  await expect(page.getByText(oldLink)).toBeVisible();
  await page.getByRole("button", { name: "Make a new link" }).click();
  await expect(page.getByText("The old link will stop working.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(oldLink)).toBeVisible();
  await page.getByRole("button", { name: "Make a new link" }).click();
  await page
    .getByRole("button", { name: "Make new link", exact: true })
    .click();
  await expect(page.getByText(oldLink)).toHaveCount(0);
  await expect(page.getByText(/\/i\/[\w-]{43}/)).toBeVisible();

  // Deleting Haldi leaves the Kapoors with no events; both screens say so.
  expect(
    (
      await page.request.delete(`/api/v1/events/${haldi}`, { headers: csrf })
    ).status(),
  ).toBe(204);
  await page.reload();
  await expect(
    page.getByText("Not invited to any event: its events were deleted."),
  ).toBeVisible();
  await page.goto("/guests");
  const list = page.getByRole("region", { name: "Guest list" });
  await expect(
    list.getByRole("link", { name: /Kapoor family/ }).getByText("No events"),
  ).toBeVisible();
  // Bulk-invite fixes it.
  await list.getByRole("checkbox", { name: "Select Kapoor family" }).check();
  await page
    .getByLabel("Event", { exact: true })
    .selectOption({ label: "Pelli" });
  await page.getByRole("button", { name: "Invite to event" }).click();
  await expect(page.getByText("Invited 1 household to Pelli.")).toBeVisible();
  await expect(
    list.getByRole("link", { name: /Kapoor family/ }).getByText("No events"),
  ).toHaveCount(0);
});

test("import: an Excel file with Indian scripts and formula-like text, and the limits", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 800 });
  const weddingId = await seedOtherWedding();
  await join(page.request, weddingId, "ADMIN", "Likhitha");
  await addEvent(page.request, "Pelli");
  await addEvent(page.request, "Mehendi", "2028-02-28");

  const longName = `వెంకట సుబ్రహ్మణ్యం ${"కుటుంబం ".repeat(8)}`.trim();
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Sheet1").addRows([
    [
      "Household name",
      "Mobile Number",
      "Side",
      "No. of people",
      "Invited to",
      "Email",
    ],
    [
      "शर्मा परिवार",
      9876555501,
      "Groom's side",
      4,
      "mehendi; PELLI",
      {
        text: "sharma@example.com",
        hyperlink: "mailto:sharma@example.com",
      },
    ],
    [longName, "+91 98765 55502", "Bride", 3, "All", null],
    ['=HYPERLINK("http://x","click")', "098765-55503", "bride", 1, "", null],
    ["Iyer 🎉 family", "9876555504", "Groom", 20, "", null],
  ]);
  // A second sheet is ignored.
  book.addWorksheet("Notes").addRow(["Not guests"]);
  const xlsx = Buffer.from(await book.xlsx.writeBuffer());

  await page.goto("/guests/import");
  await page.getByLabel("Excel or CSV file").setInputFiles({
    name: "family list.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: xlsx,
  });
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByText("Checked family list.xlsx")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import 4 households" }),
  ).toBeVisible();
  await page.getByText("Show the 4 households to add").click();
  await expect(page.getByText(longName)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Import 4 households" }).click();
  await expect(page.getByText("Added 4 households.")).toBeVisible();

  const guests = (await (await page.request.get("/api/v1/guests")).json())
    .data as {
    name: string;
    phone: string;
    email: string | null;
    allowedCount: number;
    invitedEvents: { name: string }[];
  }[];
  const byName = new Map(guests.map((g) => [g.name, g]));
  expect(byName.get("शर्मा परिवार")).toMatchObject({
    phone: "+919876555501",
    email: "sharma@example.com",
    allowedCount: 4,
  });
  expect(
    byName
      .get("शर्मा परिवार")!
      .invitedEvents.map((e) => e.name)
      .sort(),
  ).toEqual(["Mehendi", "Pelli"]);
  expect(byName.get(longName)!.invitedEvents).toHaveLength(2);
  expect(byName.get('=HYPERLINK("http://x","click")')).toMatchObject({
    phone: "+919876555503",
    invitedEvents: [{ name: "Pelli" }],
  });
  expect(byName.get("Iyer 🎉 family")?.allowedCount).toBe(20);

  // The export keeps formula-like text as text, never a formula.
  const file = await page.request.get("/api/v1/guests/export?format=xlsx");
  const exported = new ExcelJS.Workbook();
  await exported.xlsx.load((await file.body()) as unknown as ArrayBuffer);
  const sheet = exported.worksheets[0]!;
  const cells = sheet.getColumn(1).values.slice(2);
  expect(cells).toContain('=HYPERLINK("http://x","click")');
  sheet.getColumn(1).eachCell((cell) => {
    expect(cell.type).not.toBe(ExcelJS.ValueType.Formula);
  });

  // Importing the same file again: all four are already on the list.
  await page.getByRole("link", { name: "Go to the guest list" }).click();
  await page.goto("/guests/import");
  await page.getByLabel("Excel or CSV file").setInputFiles({
    name: "family list.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: xlsx,
  });
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(
    page.getByText("Already on the list (same phone)"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Nothing to import" }),
  ).toBeDisabled();

  // Too big, empty, no column names, too many rows.
  const check = async (name: string, buffer: Buffer, message: RegExp) => {
    await page
      .getByRole("button", { name: "Choose another file" })
      .click({
        timeout: 2_000,
      })
      .catch(() => undefined);
    await page.getByLabel("Excel or CSV file").setInputFiles({
      name,
      mimeType: "text/csv",
      buffer,
    });
    await page.getByRole("button", { name: "Check the file" }).click();
    await expect(page.getByText(message)).toBeVisible();
  };
  await check(
    "big.csv",
    Buffer.alloc(2 * 1024 * 1024 + 10, "a"),
    /Choose a file of up to 2 MB/,
  );
  await check("empty.csv", Buffer.from(" \n \n"), /The file is empty/);
  await check(
    "names.csv",
    Buffer.from("Ramesh,9876543210\n"),
    /Missing: Name, Phone, Side, People/,
  );
  const many = ["Name,Phone,Side,People"];
  for (let i = 0; i < 3001; i++)
    many.push(`F${i},9${String(i).padStart(9, "0")},Bride,1`);
  await check(
    "many.csv",
    Buffer.from(many.join("\n")),
    /up to 3,000 households/,
  );
  const latin1 = Buffer.from([
    ...Buffer.from("Name,Phone,Side,People\nJos"),
    0xe9,
    ...Buffer.from(",9876543210,Bride,1\n"),
  ]);
  await check("latin1.csv", latin1, /Save the CSV as UTF-8/);
});
