import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  getCurrentSession,
  signup,
  verifyEmail,
  type StartedSession,
} from "@/modules/auth";
import {
  listNotifications,
  listNotificationsQuerySchema,
  markNotificationsRead,
  markReadSchema,
  notificationsPolicy,
  notifyJobFailed,
} from "@/modules/notifications";
import {
  createTask,
  createTaskSchema,
  updateTask,
  updateTaskSchema,
} from "@/modules/tasks";
import { acceptInvite, createInvite, createWedding } from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import { jobModels } from "@/platform/jobs";
import { authorize, type Role, type WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD "Notifications"; API Design `GET /notifications`, `POST
// /notifications/read`; decision 78.

vi.setConfig({ testTimeout: 60_000 });

describe("notification schemas and policy", () => {
  it("marks some or all as read, nothing else", () => {
    expect(
      markReadSchema.safeParse({ ids: ["0123456789abcdef01234567"] }).success,
    ).toBe(true);
    expect(markReadSchema.safeParse({ all: true }).success).toBe(true);
    for (const bad of [{}, { all: false }, { ids: [] }, { ids: ["x"] }]) {
      expect(markReadSchema.safeParse(bad).success).toBe(false);
    }
    expect(listNotificationsQuerySchema.parse({}).limit).toBe(20);
  });

  it("is for every organiser, the photographer included (API Design)", () => {
    for (const role of ["ADMIN", "MANAGER", "PHOTOGRAPHER"] as Role[]) {
      expect(() =>
        authorize(
          { userId: "u", emailVerified: true, weddingId: "w", role },
          notificationsPolicy,
          "notifications.list",
        ),
      ).not.toThrow();
    }
  });
});

let db: Awaited<ReturnType<typeof startTestDb>> | undefined;

beforeAll(async () => {
  if (!TEST_DB_URI) return;
  db = await startTestDb("notifications");
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

const client = { ip: "203.0.113.70", userAgent: "vitest" };

/** Runs something that prints emails, and returns what was printed. */
async function printed(run: () => Promise<unknown>) {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    await run();
    return log.mock.calls.map((call) => String(call[0])).join("\n");
  } finally {
    log.mockRestore();
  }
}

async function adminWithWedding() {
  let started!: StartedSession;
  const text = await printed(async () => {
    started = await signup(
      {
        name: "Likhitha",
        email: "likhitha.notify@example.com",
        password: "a-long-password",
      },
      client,
    );
  });
  await verifyEmail(/verify\?token=([\w-]+)/.exec(text)![1]!);
  await createWedding((await getCurrentSession(started.token))!.context, {
    brideName: "Likhitha",
    groomName: "Kaushik",
    title: "KaLi's era",
    date: "2028-01-28",
    city: "Hyderabad",
    slug: "kalis-era-notify",
  });
  return (await getCurrentSession(started.token))!.context as WeddingContext;
}

async function managerOf(admin: WeddingContext) {
  const email = "priya.notify@example.com";
  const text = await printed(() =>
    createInvite(admin, "Likhitha", { name: "Priya", email, role: "MANAGER" }),
  );
  const started = await signup(
    { name: "Priya", email, password: "a-long-password" },
    client,
    undefined,
    { sendVerification: false },
  );
  await acceptInvite(
    { id: started.result.user.id, email },
    /\/invite\/([\w-]+)/.exec(text)![1]!,
  );
  return (await getCurrentSession(started.token))!.context as WeddingContext;
}

const list = (ctx: WeddingContext) =>
  listNotifications(ctx, listNotificationsQuerySchema.parse({}));

describe.skipIf(!TEST_DB_URI)("notifications", () => {
  let admin: WeddingContext;
  let manager: WeddingContext;

  beforeAll(async () => {
    admin = await adminWithWedding();
    manager = await managerOf(admin);
  }, 120_000);

  it("tells Admins when a family member joins", async () => {
    const feed = await list(admin);
    expect(feed.notifications.map((n) => [n.type, n.title, n.link])).toEqual([
      ["MEMBER_JOINED", "Priya joined as a Manager", "/settings/members"],
    ]);
    expect(feed.unreadCount).toBe(1);
    // The person who joined isn't told about themselves.
    expect((await list(manager)).notifications).toEqual([]);
  });

  it("tells the assignee in the bell and by one email, never yourself", async () => {
    // Assigning yourself: no notice, no email.
    const own = await printed(() =>
      createTask(
        admin,
        createTaskSchema.parse({
          title: "My own task",
          assigneeId: admin.userId,
        }),
      ),
    );
    expect(own).not.toContain("New task");

    const email = await printed(() =>
      createTask(
        admin,
        createTaskSchema.parse({
          title: "Book the DJ",
          assigneeId: manager.userId,
          dueDate: "2027-12-01",
        }),
      ),
    );
    // The email went through the queue and was sent straight away.
    expect(email).toContain("To: priya.notify@example.com");
    expect(email).toContain("Subject: New task: Book the DJ");
    expect(email).toContain("Likhitha assigned you a task in KaLi's era");
    expect(email).toContain("Due: 1 December 2027");
    const { Job } = jobModels(await connectDb());
    const job = await Job.findOne({
      idempotencyKey: { $regex: `^TASK_ASSIGNED:${manager.userId}:` },
    });
    expect(job).toMatchObject({ status: "DONE", type: "EMAIL_SEND" });
    expect(String(job!.weddingId)).toBe(admin.weddingId);

    const feed = await list(manager);
    expect(feed.unreadCount).toBe(1);
    expect(feed.notifications[0]).toMatchObject({
      type: "TASK_ASSIGNED",
      title: "New task: Book the DJ",
      body: "From Likhitha · due 1 Dec 2027",
      readAt: null,
    });
    expect(feed.notifications[0]!.link).toMatch(/^\/tasks\/[0-9a-f]{24}$/);
  });

  it("tells the new assignee when a task is reassigned, not on other edits", async () => {
    const task = await createTask(
      manager,
      createTaskSchema.parse({ title: "Order sweets" }),
    );
    await printed(() =>
      updateTask(
        manager,
        task.id,
        updateTaskSchema.parse({ assigneeId: admin.userId }),
      ),
    );
    const before = (await list(admin)).notifications.length;
    expect((await list(admin)).notifications[0]).toMatchObject({
      title: "New task: Order sweets",
      body: "From Priya",
    });
    await printed(() =>
      updateTask(
        manager,
        task.id,
        updateTaskSchema.parse({ priority: "HIGH" }),
      ),
    );
    expect((await list(admin)).notifications.length).toBe(before);
  });

  it("marks one or all read, only the reader's own", async () => {
    const feed = await list(admin);
    const [first] = feed.notifications;
    const after = await markNotificationsRead(
      admin,
      markReadSchema.parse({ ids: [first!.id] }),
    );
    expect(after.unreadCount).toBe(feed.unreadCount - 1);
    // Someone else's notice can't be marked by passing its id.
    const managerNotice = (await list(manager)).notifications[0]!;
    await markNotificationsRead(
      admin,
      markReadSchema.parse({ ids: [managerNotice.id] }),
    );
    expect((await list(manager)).notifications[0]!.readAt).toBeNull();

    expect(
      (await markNotificationsRead(admin, markReadSchema.parse({ all: true })))
        .unreadCount,
    ).toBe(0);
    expect((await list(manager)).unreadCount).toBe(1);
  });

  it("tells Admins when an email kept failing", async () => {
    await notifyJobFailed({
      weddingId: admin.weddingId,
      adminIds: [admin.userId],
      job: {
        type: "EMAIL_SEND",
        payload: { to: "someone@example.com" },
        lastError: "Gmail said no",
      },
    });
    expect((await list(admin)).notifications[0]).toMatchObject({
      type: "JOB_FAILED",
      title: "An email to someone@example.com couldn't be sent",
    });
  });
});
