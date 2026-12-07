import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// Per-event headcount for caterers (PRD "Per-event headcount"; API Design
// `GET /events/{id}/headcount?format=json|xlsx|pdf`; decision 88).
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

test("organisers download an event's headcount as Excel or PDF on a phone", async ({
  browser,
  baseURL,
  playwright,
}) => {
  test.setTimeout(180_000);
  // A fresh wedding: Other & Wedding, 1 March 2028.
  const weddingId = await seedOtherWedding();
  const member = async (role: "ADMIN" | "MANAGER", name: string) => {
    const email = `headcount.${randomBytes(3).toString("hex")}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 360, height: 800 },
      extraHTTPHeaders: ownVisitor(),
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const signedUp = await page.request.post(
      `/api/v1/auth/signup?invite=${token}`,
      {
        headers: csrf,
        data: { name, email, password: "e2e-headcount-password" },
      },
    );
    expect(signedUp.status()).toBe(201);
    return page;
  };
  const admin = await member("ADMIN", "Likhitha");

  const event = async (name: string, date: string) =>
    (
      await (
        await admin.request.post("/api/v1/events", {
          headers: csrf,
          data: {
            name,
            startAt: `${date}T19:00:00+05:30`,
            endAt: `${date}T23:00:00+05:30`,
            venue: { name: "Grand Ballroom", address: "HITEC City, Hyderabad" },
          },
        })
      ).json()
    ).data.id as string;
  const pelli = await event("Pelli", "2028-03-01");
  const sangeet = await event("Sangeet", "2028-02-29");

  const household = async (
    name: string,
    phone: string,
    allowedCount: number,
  ) => {
    const created = await admin.request.post("/api/v1/guests", {
      headers: csrf,
      data: {
        name,
        phone,
        side: "BRIDE",
        allowedCount,
        invitedEventIds: [pelli],
      },
    });
    expect(created.status()).toBe(201);
    return new URL((await created.json()).data.inviteUrl).pathname.slice(3);
  };
  const answer = async (
    token: string,
    status: "ATTENDING" | "NOT_ATTENDING",
    count: number,
  ) => {
    const saved = await admin.request.put(`/api/v1/public/i/${token}/rsvp`, {
      headers: csrf,
      data: { responses: [{ eventId: pelli, status, count }] },
    });
    expect(saved.status()).toBe(200);
  };
  await answer(
    await household("Sharma family", "9876511001", 4),
    "ATTENDING",
    3,
  );
  await answer(await household("Rao family", "9876511002", 2), "ATTENDING", 2);
  await answer(
    await household("Iyer family", "9876511003", 2),
    "NOT_ATTENDING",
    0,
  );
  await household("Khan family", "9876511004", 5);

  // The numbers, as the API gives them.
  const json = await admin.request.get(`/api/v1/events/${pelli}/headcount`);
  expect(json.status()).toBe(200);
  expect((await json.json()).data).toMatchObject({
    totals: { households: 2, people: 5 },
    notAttending: 1,
    pending: { households: 1, upTo: 5 },
  });
  expect(
    (
      await admin.request.get(`/api/v1/events/${pelli}/headcount?format=csv`)
    ).status(),
  ).toBe(400);

  // On the event's page.
  await admin.goto(`/events/${pelli}`);
  const card = admin.getByRole("region", { name: "Headcount" });
  await expect(card.getByText("People attending")).toBeVisible();
  await expect(card).toContainText("5");
  await expect(card).toContainText("2 households");
  await expect(card).toContainText("1household, up to 5 more people");

  const excel = admin.waitForEvent("download");
  await card.getByRole("link", { name: "Download Excel" }).click();
  const xlsx = await excel;
  expect(xlsx.suggestedFilename()).toMatch(
    /^headcount-pelli-\d{4}-\d{2}-\d{2}\.xlsx$/,
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    (await readFile((await xlsx.path())!)).buffer as ArrayBuffer,
  );
  const sheet = workbook.getWorksheet("Headcount")!;
  const names: unknown[] = [];
  sheet.eachRow((row) => names.push(row.getCell(2).value));
  expect(names).toEqual(
    expect.arrayContaining(["Rao family", "Sharma family", "Total"]),
  );
  expect(names).not.toContain("Iyer family");

  const pdf = admin.waitForEvent("download");
  await card.getByRole("link", { name: "Download PDF" }).click();
  const file = await pdf;
  expect(file.suggestedFilename()).toMatch(/^headcount-pelli-.+\.pdf$/);
  expect((await readFile((await file.path())!)).subarray(0, 5).toString()).toBe(
    "%PDF-",
  );

  // An event nobody is invited to yet says so.
  await admin.goto(`/events/${sangeet}`);
  await expect(
    admin.getByText("No households invited to Sangeet yet"),
  ).toBeVisible();

  // From the dashboard's RSVP summary to the event's headcount.
  await admin.goto("/dashboard");
  await admin.getByRole("link", { name: "Pelli headcount" }).click();
  await expect(admin).toHaveURL(new RegExp(`/events/${pelli}#card-headcount$`));

  // Managers download too; nobody signed out does.
  const manager = await member("MANAGER", "Venu");
  const managerPdf = await manager.request.get(
    `/api/v1/events/${pelli}/headcount?format=pdf`,
  );
  expect(managerPdf.status()).toBe(200);
  expect(managerPdf.headers()["content-type"]).toBe("application/pdf");
  const outsider = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: ownVisitor(),
  });
  expect(
    (
      await outsider.get(`/api/v1/events/${pelli}/headcount?format=xlsx`)
    ).status(),
  ).toBe(401);
  await outsider.dispose();
});
