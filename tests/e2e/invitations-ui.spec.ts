import { randomBytes } from "node:crypto";

import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// The organisers' invitation screens (PRD "Sending invitations"; decision
// 84): the household page, bulk email on the guest list, the Invitations
// page, the dashboard card and sharing an event. Email is off in tests,
// and WhatsApp pages are answered locally, so nothing leaves.
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

/** wa.me never loads for real: the test answers it. */
async function fakeWhatsapp(context: BrowserContext) {
  await context.route("https://wa.me/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>WhatsApp</p>" }),
  );
}

/** Clicks a button that opens WhatsApp and returns the address it opened. */
async function whatsappFrom(page: Page, button: string | RegExp) {
  const [popup] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("button", { name: button }).click(),
  ]);
  await popup.waitForURL(/wa\.me/);
  const url = decodeURIComponent(popup.url());
  await popup.close();
  return url;
}

test("an Admin sends invitations from a phone: one household, bulk, and the WhatsApp list", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await fakeWhatsapp(page.context());
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  const email = `send.ui.${tag}@example.com`;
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
        data: { name: "Likhitha", email, password: "e2e-send-ui-password" },
      })
    ).status(),
  ).toBe(201);
  const pelli = (
    await (
      await page.request.post("/api/v1/events", {
        headers: csrf,
        data: {
          name: "Pelli",
          startAt: "2028-03-01T10:00:00+05:30",
          endAt: "2028-03-01T14:00:00+05:30",
          venue: { name: "Royal Pavilion", address: "Banjara Hills" },
          dressCode: "Traditional",
        },
      })
    ).json()
  ).data.id;
  const add = async (name: string, phone: string, mail?: string) =>
    (
      await (
        await page.request.post("/api/v1/guests", {
          headers: csrf,
          data: {
            name,
            phone,
            ...(mail && { email: mail }),
            side: "BRIDE",
            allowedCount: 2,
            invitedEventIds: [pelli],
          },
        })
      ).json()
    ).data as { id: string };
  const sharma = await add("Sharma family", "9876588801", "sharma@example.com");
  const rao = await add("Rao family", "9876588802");
  await add("Iyer family", "9876588803", "iyer@example.com");
  await add("Kapoor family", "9876588804");

  // The household page: email the invitation, then remind.
  await page.goto(`/guests/${sharma.id}`);
  await expect(page.getByText("Not sent yet.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remind by email" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Email the invitation" }).click();
  await expect(
    page.getByText("Invitation emailed to Sharma family."),
  ).toBeVisible();
  await expect(page.getByText(/^Sent by email on/)).toBeVisible();
  await page.getByRole("button", { name: "Remind by email" }).click();
  await expect(
    page.getByText("Reminder emailed to Sharma family."),
  ).toBeVisible();
  await expect(page.getByText(/Last reminder on/)).toBeVisible();
  await page.getByRole("button", { name: "Remind by email" }).click();
  await expect(page.getByText(/reminded recently/)).toBeVisible();

  // No email: WhatsApp opens with their number and link typed in.
  await page.goto(`/guests/${rao.id}`);
  await expect(
    page.getByRole("button", { name: "Email the invitation" }),
  ).toHaveCount(0);
  const raoChat = await whatsappFrom(page, "Share on WhatsApp");
  expect(raoChat).toContain("wa.me/919876588802?text=Dear Rao family,");
  expect(raoChat).toMatch(/\/i\/[\w-]{43}/);
  await expect(page.getByText(/Press Send there/)).toBeVisible();
  await expect(page.getByText(/^Sent by WhatsApp on/)).toBeVisible();

  // The guest list: Admins email the selected.
  await page.goto("/guests");
  const list = page.getByRole("region", { name: "Guest list" });
  await list.getByRole("checkbox", { name: "Select Iyer family" }).check();
  await list.getByRole("checkbox", { name: "Select Kapoor family" }).check();
  await page.getByRole("button", { name: "Email invitations" }).click();
  await expect(
    page.getByText(
      "Emailing 1 invitation. 1 household without email: share on WhatsApp from their page.",
    ),
  ).toBeVisible();

  // The Invitations page, from the menu.
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Invitations" }),
  ).toBeVisible();
  await expect(page.getByText("3 of 4 households invited")).toBeVisible();
  await page.goto("/invitations");
  const totals = page.getByLabel("Invitations so far");
  await expect(totals).toContainText("Not sent1");
  await expect(totals).toContainText("Sent3");
  await expect(
    page.getByText(/Email isn't set up on this server/),
  ).toBeVisible();
  // Bulk asks once more before emailing.
  await page.getByRole("button", { name: "Email reminders" }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(
    page.getByText(/Emailing reminders to 1 household\./),
  ).toBeVisible();
  // The WhatsApp list: Kapoor hasn't been sent theirs.
  const whatsapp = page.getByRole("region", { name: "Send via WhatsApp" });
  await expect(
    whatsapp.getByRole("link", { name: "Kapoor family" }),
  ).toBeVisible();
  await expect(whatsapp.getByRole("link", { name: "Rao family" })).toHaveCount(
    0,
  );
  const kapoorChat = await whatsappFrom(
    page,
    "Share the invitation with Kapoor family on WhatsApp",
  );
  expect(kapoorChat).toContain("wa.me/919876588804?text=Dear Kapoor family,");
  await expect(page.getByText("All shared")).toBeVisible();
  await page.getByRole("link", { name: "Show all without email" }).click();
  await expect(
    whatsapp.getByRole("link", { name: "Rao family" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);

  // An event's details, for any chat.
  await page.goto(`/events/${pelli}`);
  const share = page.getByRole("link", { name: /Share on WhatsApp/ });
  const href = decodeURIComponent((await share.getAttribute("href"))!);
  expect(href).toContain("https://wa.me/?text=*Pelli*");
  expect(href).toContain("Dress code: Traditional");

  // A Manager: the WhatsApp list, but no bulk email or queue.
  const managerContext = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
    extraHTTPHeaders: ownVisitor(),
  });
  const manager = await managerContext.newPage();
  const managerEmail = `send.ui.manager.${tag}@example.com`;
  const managerToken = await seedInvite({
    email: managerEmail,
    role: "MANAGER",
    weddingId,
    name: "Priya",
  });
  await manager.request.post(`/api/v1/auth/signup?invite=${managerToken}`, {
    headers: csrf,
    data: {
      name: "Priya",
      email: managerEmail,
      password: "e2e-send-ui-password",
    },
  });
  await manager.goto("/invitations");
  await expect(
    manager.getByRole("heading", { name: "Send via WhatsApp" }),
  ).toBeVisible();
  await expect(
    manager.getByRole("heading", { name: "Email everyone" }),
  ).toHaveCount(0);
  await expect(
    manager.getByRole("heading", { name: "Email queue" }),
  ).toHaveCount(0);
  await manager.goto("/guests");
  await manager
    .getByRole("region", { name: "Guest list" })
    .getByRole("checkbox", { name: "Select Iyer family" })
    .check();
  await expect(
    manager.getByRole("button", { name: "Email invitations" }),
  ).toHaveCount(0);
  await managerContext.close();
});
