import { randomBytes } from "node:crypto";

import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// QA of notifications beyond the main path in notifications.spec.ts: the
// API's rules, privacy, when a notice is (and isn't) sent, and the bell on a
// phone (PRD "Notifications"; API Design; decision 78).
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };

/** A wedding with an Admin and a Manager, each signed in. */
async function weddingWithTwo(
  playwright: {
    request: { newContext: (o: object) => Promise<APIRequestContext> };
  },
  baseURL: string | undefined,
  managerRequest?: APIRequestContext,
) {
  const weddingId = await seedOtherWedding();
  const tag = randomBytes(3).toString("hex");
  const join = async (
    request: APIRequestContext,
    role: "ADMIN" | "MANAGER",
    name: string,
  ) => {
    const email = `qa.${role.toLowerCase()}.${tag}@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: { ...csrf, ...ownVisitor() },
      data: { name, email, password: "e2e-qa-notify-password" },
    });
    expect(res.status()).toBe(201);
    return (await res.json()).data.user.id as string;
  };
  const admin = await playwright.request.newContext({ baseURL });
  const adminId = await join(admin, "ADMIN", "Likhitha");
  const manager =
    managerRequest ?? (await playwright.request.newContext({ baseURL }));
  const managerId = await join(manager, "MANAGER", "Priya");
  return { admin, adminId, manager, managerId };
}

const assign = (request: APIRequestContext, data: Record<string, unknown>) =>
  request.post("/api/v1/tasks", { headers: csrf, data });

const feed = async (request: APIRequestContext, query = "") =>
  (await request.get(`/api/v1/notifications${query}`)).json();

test("the API checks login, the CSRF header and its input", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { admin } = await weddingWithTwo(playwright, baseURL);
  const anon = await playwright.request.newContext({ baseURL });
  expect((await anon.get("/api/v1/notifications")).status()).toBe(401);
  expect(
    (
      await anon.post("/api/v1/notifications/read", {
        headers: csrf,
        data: { all: true },
      })
    ).status(),
  ).toBe(401);

  // Without the CSRF header, nothing is marked.
  expect(
    (
      await admin.post("/api/v1/notifications/read", { data: { all: true } })
    ).status(),
  ).toBe(403);
  for (const bad of [
    {},
    { all: false },
    { ids: [] },
    { ids: ["not-an-id"] },
    { all: true, extra: 1 },
  ]) {
    const res = await admin.post("/api/v1/notifications/read", {
      headers: csrf,
      data: bad,
    });
    expect(res.status(), JSON.stringify(bad)).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
  }
  for (const query of ["?limit=0", "?limit=51", "?limit=abc", "?cursor=%%%"]) {
    expect(
      (await admin.get(`/api/v1/notifications${query}`)).status(),
      query,
    ).toBe(400);
  }
  await anon.dispose();
  await admin.dispose();
});

test("notices go to the right person, only when a task is (re)assigned", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const { admin, adminId, manager, managerId } = await weddingWithTwo(
    playwright,
    baseURL,
  );
  // Likhitha's "Priya joined" notice is there from the start.
  const start = await feed(admin);
  expect(start.data.map((n: { type: string }) => n.type)).toEqual([
    "MEMBER_JOINED",
  ]);

  // Assigning yourself: nothing.
  await assign(admin, { title: "My own task", assigneeId: adminId });
  expect((await feed(admin)).unreadCount).toBe(1);

  // Unassigned, then edited: nothing. Then assigned to Priya: one notice.
  const created = await assign(admin, { title: "Order sweets" });
  const taskId = (await created.json()).data.id as string;
  await admin.patch(`/api/v1/tasks/${taskId}`, {
    headers: csrf,
    data: { priority: "HIGH" },
  });
  expect((await feed(manager)).data).toEqual([]);
  await admin.patch(`/api/v1/tasks/${taskId}`, {
    headers: csrf,
    data: { assigneeId: managerId },
  });
  let priya = await feed(manager);
  expect(priya.unreadCount).toBe(1);
  expect(priya.data[0]).toMatchObject({
    type: "TASK_ASSIGNED",
    title: "New task: Order sweets",
    body: "From Likhitha",
    link: `/tasks/${taskId}`,
  });

  // Other edits to her task, and moving it along: no new notice.
  await admin.patch(`/api/v1/tasks/${taskId}`, {
    headers: csrf,
    data: { title: "Order sweets and savouries", status: "IN_PROGRESS" },
  });
  expect((await feed(manager)).data).toHaveLength(1);

  // Unassigning tells nobody; reassigning to Likhitha tells her (Priya did it).
  await manager.patch(`/api/v1/tasks/${taskId}`, {
    headers: csrf,
    data: { assigneeId: "" },
  });
  expect((await feed(admin)).data).toHaveLength(1);
  await manager.patch(`/api/v1/tasks/${taskId}`, {
    headers: csrf,
    data: { assigneeId: adminId },
  });
  const likhitha = await feed(admin);
  expect(likhitha.data[0]).toMatchObject({
    title: "New task: Order sweets and savouries",
    body: "From Priya",
  });
  priya = await feed(manager);
  expect(priya.data).toHaveLength(1);

  // Marking someone else's notice by id does nothing.
  await admin.post("/api/v1/notifications/read", {
    headers: csrf,
    data: { ids: [priya.data[0].id] },
  });
  expect((await feed(manager)).unreadCount).toBe(1);
  await admin.dispose();
  await manager.dispose();
});

test("another wedding sees none of it", async ({ playwright, baseURL }) => {
  test.setTimeout(150_000);
  const first = await weddingWithTwo(playwright, baseURL);
  const second = await weddingWithTwo(playwright, baseURL);
  await assign(first.admin, {
    title: "Secret task",
    assigneeId: first.managerId,
  });
  // Assigning someone from another wedding is refused, and tells nobody.
  const outsider = await assign(second.admin, {
    title: "Cross-wedding task",
    assigneeId: first.managerId,
  });
  expect(outsider.status()).toBe(400);
  const theirs = await feed(first.manager);
  expect(theirs.data.map((n: { title: string }) => n.title)).toEqual([
    "New task: Secret task",
  ]);
  for (const who of [second.admin, second.manager]) {
    const body = await feed(who);
    expect(JSON.stringify(body)).not.toContain("Secret task");
    // Can't mark the other wedding's notice either.
    await who.post("/api/v1/notifications/read", {
      headers: csrf,
      data: { ids: [theirs.data[0].id] },
    });
  }
  expect((await feed(first.manager)).unreadCount).toBe(1);
  for (const c of [first.admin, first.manager, second.admin, second.manager]) {
    await c.dispose();
  }
});

test("the list pages newest first, 20 at a time", async ({
  playwright,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const { admin, manager, managerId } = await weddingWithTwo(
    playwright,
    baseURL,
  );
  for (let i = 1; i <= 23; i++) {
    await assign(admin, { title: `Task ${i}`, assigneeId: managerId });
  }
  const first = await feed(manager);
  expect(first.data).toHaveLength(20);
  expect(first.unreadCount).toBe(23);
  expect(first.data[0].title).toBe("New task: Task 23");
  expect(first.page.nextCursor).toEqual(expect.any(String));
  const second = await feed(
    manager,
    `?cursor=${encodeURIComponent(first.page.nextCursor)}`,
  );
  expect(second.data.map((n: { title: string }) => n.title)).toEqual([
    "New task: Task 3",
    "New task: Task 2",
    "New task: Task 1",
  ]);
  expect(second.page.nextCursor).toBeNull();
  await admin.dispose();
  await manager.dispose();
});

async function openBell(page: Page) {
  const bell = page.getByRole("button", { name: /^Notifications/ });
  await bell.click();
  return page.getByRole("dialog", { name: "Notifications" });
}

test("the bell on a phone: 9+, long titles, mark all, Escape and tap outside", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 740 });
  const { admin, managerId } = await weddingWithTwo(
    playwright,
    baseURL,
    page.request,
  );
  const long =
    "Confirm the mehendi artist, the haldi flowers and the sangeet choreographer with every family elder";
  await assign(admin, { title: long, assigneeId: managerId });
  for (let i = 1; i <= 10; i++) {
    await assign(admin, { title: `Errand ${i}`, assigneeId: managerId });
  }

  await page.goto("/dashboard");
  const bell = page.getByRole("button", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName("Notifications, 11 unread");
  await expect(bell.getByText("9+")).toBeVisible();

  const panel = await openBell(page);
  await expect(panel).toBeVisible();
  // The panel and its longest title stay inside a 360px screen.
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await expect(panel.getByText(`New task: ${long}`)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await expect(panel.getByText("Unread:")).toHaveCount(11);

  // Escape closes it; so does a tap outside.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await openBell(page);
  await page.mouse.click(180, 500);
  await expect(panel).toBeHidden();

  // Mark all as read: the count goes, the button goes, and it stays so.
  await openBell(page);
  await panel.getByRole("button", { name: "Mark all as read" }).click();
  await expect(bell).toHaveAccessibleName("Notifications");
  await expect(
    panel.getByRole("button", { name: "Mark all as read" }),
  ).toHaveCount(0);
  await expect(panel.getByText("Unread:")).toHaveCount(0);
  await page.reload();
  await expect(bell).toHaveAccessibleName("Notifications");
  await admin.dispose();
});
