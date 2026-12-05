import { randomBytes } from "node:crypto";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// Sending invitations through the API (PRD "Sending invitations"; API
// Design "Invitations"; decision 83). Email is switched off for the tests,
// so nothing really leaves.
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

test("organisers email, share on WhatsApp, remind and bulk-send; Admins see the queue", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  const join = async (role: "ADMIN" | "MANAGER", name: string) => {
    const request = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: ownVisitor(),
    });
    const email = `send.${role.toLowerCase()}.${tag}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: csrf,
      data: { name, email, password: "e2e-send-password" },
    });
    expect(res.status()).toBe(201);
    return request;
  };
  const admin = await join("ADMIN", "Likhitha");
  const manager = await join("MANAGER", "Priya");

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
  const add = async (name: string, phone: string, email?: string) =>
    (
      await (
        await admin.post("/api/v1/guests", {
          headers: csrf,
          data: {
            name,
            phone,
            ...(email && { email }),
            side: "BRIDE",
            allowedCount: 2,
            invitedEventIds: [pelli],
          },
        })
      ).json()
    ).data as { id: string; inviteUrl: string };
  const sharma = await add("Sharma family", "9876577701", "sharma@example.com");
  const rao = await add("Rao family", "9876577702");
  const iyer = await add("Iyer family", "9876577703", "iyer@example.com");
  const status = async (id: string) =>
    (await (await admin.get(`/api/v1/guests/${id}`)).json()).data.inviteStatus;
  const post = (request: APIRequestContext, path: string, data?: object) =>
    request.post(path, { headers: csrf, ...(data && { data }) });

  // A Manager emails one household: 202, then Sent.
  const invited = await post(manager, `/api/v1/guests/${sharma.id}/invite`);
  expect(invited.status()).toBe(202);
  expect(await status(sharma.id)).toBe("SENT");
  // No email: 400, pointing to WhatsApp.
  const noEmail = await post(manager, `/api/v1/guests/${rao.id}/invite`);
  expect(noEmail.status()).toBe(400);
  expect((await noEmail.json()).error.message).toContain("WhatsApp");

  // WhatsApp: the link opens a chat with the household's number.
  const shared = await post(manager, `/api/v1/guests/${rao.id}/whatsapp`);
  expect(shared.status()).toBe(200);
  const url = (await shared.json()).data.url as string;
  expect(url).toMatch(/^https:\/\/wa\.me\/919876577702\?text=/);
  expect(decodeURIComponent(url)).toContain(rao.inviteUrl);
  expect(await status(rao.id)).toBe("SENT");

  // Reminders: not before the invitation, then once in 3 days.
  expect(
    (await post(manager, `/api/v1/guests/${iyer.id}/remind`)).status(),
  ).toBe(400);
  expect(
    (await post(manager, `/api/v1/guests/${sharma.id}/remind`)).status(),
  ).toBe(202);
  const again = await post(admin, `/api/v1/guests/${sharma.id}/remind`);
  expect(again.status()).toBe(409);
  expect((await again.json()).error).toMatchObject({
    code: "REMINDER_TOO_SOON",
    details: { nextAllowedAt: expect.any(String) },
  });
  const waReminder = await post(admin, `/api/v1/guests/${rao.id}/whatsapp`, {
    type: "REMINDER",
  });
  expect(waReminder.status()).toBe(200);
  expect(decodeURIComponent((await waReminder.json()).data.url)).toContain(
    "A gentle reminder",
  );

  // Only Admins bulk-send and see the queue.
  expect(
    (
      await post(manager, "/api/v1/invitations/bulk", {
        type: "INVITE",
        filter: {},
      })
    ).status(),
  ).toBe(403);
  expect((await manager.get("/api/v1/invitations/queue")).status()).toBe(403);
  const bulk = await post(admin, "/api/v1/invitations/bulk", {
    type: "INVITE",
    filter: { inviteStatus: "NOT_SENT" },
  });
  expect(bulk.status()).toBe(202);
  expect((await bulk.json()).data).toMatchObject({
    matched: 1,
    queued: 1,
    withoutEmail: 0,
  });
  expect(await status(iyer.id)).toBe("SENT");
  expect(
    (
      await post(admin, "/api/v1/invitations/bulk", {
        type: "INVITE",
        guestIds: [sharma.id],
        filter: {},
      })
    ).status(),
  ).toBe(400);

  const queue = (await (await admin.get("/api/v1/invitations/queue")).json())
    .data;
  expect(queue).toMatchObject({
    dailyLimit: 450,
    failedCount: 0,
    emailSetUp: false,
  });
  expect(queue.queued + queue.sentToday).toBe(3);

  // No CSRF header, no login, another wedding's household.
  expect(
    (await manager.post(`/api/v1/guests/${sharma.id}/invite`)).status(),
  ).toBe(403);
  const anon = await playwright.request.newContext({ baseURL });
  expect(
    (await post(anon, `/api/v1/guests/${sharma.id}/whatsapp`)).status(),
  ).toBe(401);
  const elsewhere = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: ownVisitor(),
  });
  const otherWedding = await seedOtherWedding();
  const otherEmail = `send.other.${tag}@example.com`;
  const otherToken = await seedInvite({
    email: otherEmail,
    role: "ADMIN",
    weddingId: otherWedding,
    name: "Other",
  });
  await elsewhere.post(`/api/v1/auth/signup?invite=${otherToken}`, {
    headers: csrf,
    data: { name: "Other", email: otherEmail, password: "e2e-send-password" },
  });
  expect(
    (await post(elsewhere, `/api/v1/guests/${sharma.id}/invite`)).status(),
  ).toBe(404);

  // Activity says who sent what.
  const activity = (await (await admin.get("/api/v1/activity")).json()).data
    .map((entry: { summary: string }) => entry.summary)
    .join("\n");
  expect(activity).toContain("emailed the invitation to 'Sharma family'");
  expect(activity).toContain(
    "shared the invitation with 'Rao family' on WhatsApp",
  );
  expect(activity).toContain("emailed a reminder to 'Sharma family'");
  expect(activity).toContain("emailed invitations to 1 household");
  for (const c of [admin, manager, anon, elsewhere]) await c.dispose();
});
