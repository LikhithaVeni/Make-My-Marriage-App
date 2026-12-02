import { expect, test } from "@playwright/test";

import { ownVisitor } from "./support/client-ip";
import { E2E_DB_URI } from "./support/e2e-db";
import { closeDb, seedInvite, seedOtherWedding } from "./support/invites";

// Notifications and the job runner (PRD "Notifications"; API Design
// `GET /notifications`, `POST /notifications/read`, `POST /api/jobs/run`;
// decision 78).
test.skip(!E2E_DB_URI, "needs MONGODB_TEST_URI");
test.afterAll(closeDb);

const csrf = { "X-Requested-With": "mmm" };
const JOB_SECRET = "e2e-only-job-secret-not-used-anywhere-else";

test("an assignee sees the task in the bell, opens it and marks it read", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const weddingId = await seedOtherWedding();
  const join = async (
    request: typeof page.request,
    role: "ADMIN" | "MANAGER",
    name: string,
  ) => {
    const email = `notify.${role.toLowerCase()}.e2e@example.com`;
    const token = await seedInvite({ email, role, weddingId, name });
    const res = await request.post(`/api/v1/auth/signup?invite=${token}`, {
      headers: { ...csrf, ...ownVisitor() },
      data: { name, email, password: "e2e-notify-password" },
    });
    expect(res.status()).toBe(201);
    return (await res.json()).data.user.id as string;
  };
  const admin = await playwright.request.newContext({ baseURL });
  await join(admin, "ADMIN", "Likhitha");
  const managerId = await join(page.request, "MANAGER", "Priya");

  // Nothing yet for Priya.
  await page.goto("/dashboard");
  const bell = page.getByRole("button", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName("Notifications");
  await bell.click();
  await expect(page.getByText(/Nothing yet/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Likhitha assigns Priya a task.
  const task = await admin.post("/api/v1/tasks", {
    headers: csrf,
    data: {
      title: "Book the DJ",
      assigneeId: managerId,
      dueDate: "2027-12-01",
    },
  });
  const taskId = (await task.json()).data.id as string;

  // The bell shows it after a reload (or the next 60-second check).
  await page.reload();
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");
  await bell.click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(panel.getByText("New task: Book the DJ")).toBeVisible();
  await expect(panel.getByText("From Likhitha · due 1 Dec 2027")).toBeVisible();
  await panel.getByRole("button", { name: /New task: Book the DJ/ }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
  await expect(bell).toHaveAccessibleName("Notifications");

  // Likhitha hears that Priya joined; "Mark all as read" clears it.
  const adminFeed = await admin.get("/api/v1/notifications");
  const body = await adminFeed.json();
  expect(body.unreadCount).toBe(1);
  expect(body.data[0]).toMatchObject({
    type: "MEMBER_JOINED",
    title: "Priya joined as a Manager",
  });
  const read = await admin.post("/api/v1/notifications/read", {
    headers: csrf,
    data: { all: true },
  });
  expect((await read.json()).data).toEqual({ unreadCount: 0 });

  // The job runner: hidden without the secret, and runs with it.
  const anon = await playwright.request.newContext({ baseURL });
  expect((await anon.post("/api/jobs/run")).status()).toBe(404);
  // Other methods don't give the address away either (405 would).
  expect((await anon.get("/api/jobs/run")).status()).toBe(404);
  expect((await anon.delete("/api/jobs/run")).status()).toBe(404);
  expect(
    (
      await anon.post("/api/jobs/run", { headers: { "X-Job-Secret": "wrong" } })
    ).status(),
  ).toBe(404);
  const run = await anon.post("/api/jobs/run", {
    headers: { "X-Job-Secret": JOB_SECRET },
  });
  expect(run.status()).toBe(200);
  expect((await run.json()).data).toMatchObject({
    processed: expect.any(Number),
    failed: expect.any(Number),
    remaining: expect.any(Number),
  });
  expect((await anon.get("/api/v1/notifications")).status()).toBe(401);
  await anon.dispose();
  await admin.dispose();
});
