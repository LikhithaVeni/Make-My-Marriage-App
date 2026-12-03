import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema } from "@/modules/events";
import { createGuest, createGuestSchema, getGuest } from "@/modules/guests";
import {
  bulkSend,
  bulkSendSchema,
  emailQueue,
  eventShareText,
  invitationEmail,
  invitationsPolicy,
  sendInvitation,
  sendReminder,
  whatsappInvitation,
  whatsappSchema,
  whatsappText,
  whatsappUrl,
} from "@/modules/invitations";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD "Sending invitations", key flow F5 steps 4–5 and F6 step 5; API Design
// "Invitations"; System Design "Reminder throttling"; decision 83.

vi.setConfig({ testTimeout: 60_000 });

const wedding = {
  brideName: "Likhitha",
  groomName: "Kaushik",
  tagline: "invite you to celebrate with us",
  date: "2028-01-28",
  city: "Hyderabad",
};
const link = "https://example.app/i/abc";

describe("the words", () => {
  it("an invitation email lists the events and the personal link", () => {
    const email = invitationEmail({
      kind: "INVITE",
      household: "Sharma family",
      wedding,
      events: [
        {
          name: "Sangeet",
          startAt: "2028-01-27T13:30:00.000Z",
          endAt: "2028-01-27T17:30:00.000Z",
          venue: { name: "Grand Ballroom" },
        },
      ],
      link,
    });
    expect(email.subject).toBe(
      "You're invited: Likhitha & Kaushik's wedding, 28 January 2028",
    );
    expect(email.text).toContain("Dear Sharma family,");
    expect(email.text).toContain(
      "Likhitha & Kaushik invite you to celebrate with us.",
    );
    expect(email.text).toContain(
      "- Sangeet: Thursday, 27 January 2028, 7:00 PM – 11:00 PM, Grand Ballroom",
    );
    expect(email.text).toContain(link);
    expect(email.text).toContain("please don't forward it");
  });

  it("a reminder is short; no line breaks reach the subject", () => {
    const email = invitationEmail({
      kind: "REMINDER",
      household: "Rao\nfamily",
      wedding: { ...wedding, groomName: "Kau\r\nshik" },
      events: [],
      link,
    });
    expect(email.subject).toBe(
      "Reminder: Likhitha & Kau shik's wedding, 28 January 2028",
    );
    expect(email.text).toContain("Dear Rao family,");
    expect(email.text).toContain("A gentle reminder");
  });

  it("WhatsApp opens a chat with the number and the message typed in", () => {
    const text = whatsappText({
      kind: "INVITE",
      household: "Sharma family",
      wedding,
      link,
    });
    expect(text).toBe(
      [
        "Dear Sharma family,",
        "Likhitha & Kaushik invite you to celebrate with us on 28 January 2028 in Hyderabad.",
        `Your personal invitation, with all the events and directions: ${link}`,
      ].join("\n\n"),
    );
    const url = whatsappUrl("+919876543210", text);
    expect(url.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(url.split("?text=")[1]!)).toBe(text);
  });

  it("an event's details to share with anyone, without a personal link", () => {
    const text = eventShareText({
      name: "Pelli",
      startAt: "2028-01-28T13:30:00.000Z",
      endAt: "2028-01-28T17:30:00.000Z",
      muhurthamAt: "2028-01-28T16:54:00.000Z",
      venue: {
        name: "Royal Pavilion",
        address: "Banjara Hills,\nHyderabad",
        mapUrl: "https://maps.example/x",
      },
      dressCode: "Traditional",
    });
    expect(text).toBe(
      [
        "*Pelli*",
        "Friday, 28 January 2028, 7:00 PM – 11:00 PM",
        "Muhurtham: 10:24 PM",
        "Royal Pavilion, Banjara Hills, Hyderabad",
        "Dress code: Traditional",
        "Directions: https://maps.example/x",
      ].join("\n"),
    );
    // No number: WhatsApp asks who to send it to.
    expect(whatsappUrl(null, "hi")).toBe("https://wa.me/?text=hi");
  });

  it("who may send, and what a request may say", () => {
    expect(invitationsPolicy["invitations.send"]).toEqual(["ADMIN", "MANAGER"]);
    expect(invitationsPolicy["invitations.bulk"]).toEqual(["ADMIN"]);
    expect(invitationsPolicy["invitations.queue"]).toEqual(["ADMIN"]);
    expect(whatsappSchema.parse({})).toEqual({ type: "INVITE" });
    expect(whatsappSchema.safeParse({ type: "SMS" }).success).toBe(false);
    const id = "66d200000000000000000001";
    expect(bulkSendSchema.safeParse({ type: "INVITE" }).success).toBe(false);
    expect(
      bulkSendSchema.safeParse({ type: "INVITE", guestIds: [id], filter: {} })
        .success,
    ).toBe(false);
    expect(
      bulkSendSchema.safeParse({ type: "INVITE", filter: { rsvp: "PENDING" } })
        .success,
    ).toBe(false);
    expect(
      bulkSendSchema.parse({
        type: "REMINDER",
        filter: { inviteStatus: "SENT", side: "BRIDE" },
      }).filter,
    ).toEqual({ inviteStatus: "SENT", side: "BRIDE" });
  });
});

describe.skipIf(!TEST_DB_URI)("sending", () => {
  let db: Awaited<ReturnType<typeof startTestDb>> | undefined;
  beforeAll(async () => {
    db = await startTestDb("invitations_send");
  }, 120_000);
  afterAll(async () => {
    await db?.stop();
  });

  async function weddingCtx(): Promise<WeddingContext> {
    const mongoose = await connectDb();
    const userId = randomBytes(12).toString("hex");
    const { insertedId } = await mongoose.connection
      .db!.collection("weddings")
      .insertOne({
        ...wedding,
        title: "KaLi's era",
        slug: `kali-${randomBytes(4).toString("hex")}`,
        website: { published: false, showEventsPublicly: false },
        proPasswordVersion: 0,
        guestUploadCap: 100,
        storageBytes: 0,
        createdBy: userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    return { userId, weddingId: insertedId.toString(), role: "ADMIN" };
  }

  async function setUp() {
    const ctx = await weddingCtx();
    const pelli = (
      await createEvent(
        ctx,
        createEventSchema.parse({
          name: "Pelli",
          startAt: "2028-01-28T10:00:00+05:30",
          endAt: "2028-01-28T14:00:00+05:30",
          venue: { name: "Royal Pavilion", address: "Hyderabad" },
        }),
      )
    ).id;
    let n = 0;
    const household = (name: string, email?: string) =>
      createGuest(
        ctx,
        createGuestSchema.parse({
          name,
          phone: `98765${String(++n).padStart(5, "0")}`,
          ...(email && { email }),
          side: "BRIDE",
          allowedCount: 2,
          invitedEventIds: [pelli],
        }),
      );
    return { ctx, pelli, household };
  }

  async function emailJobs(weddingId: string) {
    const mongoose = await connectDb();
    return mongoose.connection
      .db!.collection("jobs")
      .find({
        weddingId: new mongoose.Types.ObjectId(weddingId),
        type: "EMAIL_SEND",
      })
      .toArray();
  }

  async function failure(promise: Promise<unknown>): Promise<AppError> {
    try {
      await promise;
    } catch (err) {
      if (err instanceof AppError) return err;
      throw err;
    }
    throw new Error("Expected an AppError");
  }

  it("emails one household and marks it Sent; no email means WhatsApp", async () => {
    const { ctx, household } = await setUp();
    const sharma = await household("Sharma family", "sharma@example.com");
    const rao = await household("Rao family");

    expect(await sendInvitation(ctx, sharma.id)).toEqual({ queued: true });
    const sent = await getGuest(ctx, sharma.id);
    expect(sent.inviteStatus).toBe("SENT");
    expect(sent.sentAt).not.toBeNull();
    const [job] = await emailJobs(ctx.weddingId);
    expect(job).toMatchObject({
      status: "DONE",
      payload: {
        template: "MESSAGE",
        to: "sharma@example.com",
        subject:
          "You're invited: Likhitha & Kaushik's wedding, 28 January 2028",
        label: "Sharma family",
      },
    });
    expect(job!.payload.text).toContain(sent.inviteUrl);

    // Pressing Send again straight away queues nothing more.
    await sendInvitation(ctx, sharma.id);
    expect(await emailJobs(ctx.weddingId)).toHaveLength(1);

    const err = await failure(sendInvitation(ctx, rao.id));
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", httpStatus: 400 });
    // Another wedding's household doesn't exist here.
    const other = await weddingCtx();
    expect((await failure(sendInvitation(other, sharma.id))).code).toBe(
      "NOT_FOUND",
    );
  });

  it("WhatsApp gives the link and marks Sent; an opened link stays opened", async () => {
    const { ctx, household } = await setUp();
    const rao = await household("Rao family");
    const { url } = await whatsappInvitation(ctx, rao.id, "INVITE");
    expect(url).toMatch(
      /^https:\/\/wa\.me\/919876500001\?text=Dear%20Rao%20family/,
    );
    expect(decodeURIComponent(url)).toContain(
      (await getGuest(ctx, rao.id)).inviteUrl,
    );
    expect((await getGuest(ctx, rao.id)).inviteStatus).toBe("SENT");

    const mongoose = await connectDb();
    await mongoose.connection
      .db!.collection("guests")
      .updateOne(
        { _id: new mongoose.Types.ObjectId(rao.id) },
        { $set: { inviteStatus: "OPENED" } },
      );
    await whatsappInvitation(ctx, rao.id, "INVITE");
    expect((await getGuest(ctx, rao.id)).inviteStatus).toBe("OPENED");
  });

  it("reminders: invited and pending only, at most once in 3 days", async () => {
    const { ctx, pelli, household } = await setUp();
    const sharma = await household("Sharma family", "sharma@example.com");

    const notYet = await failure(sendReminder(ctx, sharma.id));
    expect(notYet.message).toBe("Send the invitation first.");

    await sendInvitation(ctx, sharma.id);
    const now = new Date();
    // Two organisers press Remind at once: one reminder.
    const both = await Promise.allSettled([
      sendReminder(ctx, sharma.id, now),
      sendReminder(ctx, sharma.id, now),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = both.find(
      (r) => r.status === "rejected",
    ) as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({
      code: "REMINDER_TOO_SOON",
      httpStatus: 409,
    });
    expect(
      new Date(rejected.reason.details.nextAllowedAt).getTime() - now.getTime(),
    ).toBe(3 * 24 * 60 * 60_000);
    // WhatsApp reminders share the same 3 days.
    expect(
      (await failure(whatsappInvitation(ctx, sharma.id, "REMINDER"))).code,
    ).toBe("REMINDER_TOO_SOON");
    // Three days later it's allowed again.
    const later = new Date(now.getTime() + 3 * 24 * 60 * 60_000 + 1000);
    await expect(sendReminder(ctx, sharma.id, later)).resolves.toEqual({
      queued: true,
    });

    // Once they've answered every event, no reminders.
    const mongoose = await connectDb();
    await mongoose.connection.db!.collection("guests").updateOne(
      { _id: new mongoose.Types.ObjectId(sharma.id) },
      {
        $set: {
          rsvp: [
            {
              eventId: new mongoose.Types.ObjectId(pelli),
              status: "ATTENDING",
              count: 2,
              respondedAt: new Date(),
            },
          ],
          lastReminderAt: new Date(0),
        },
      },
    );
    expect((await failure(sendReminder(ctx, sharma.id))).message).toBe(
      "They've answered every event.",
    );
    const reminders = (await emailJobs(ctx.weddingId)).filter(
      (job) => job.payload.kind === "REMINDER",
    );
    expect(reminders).toHaveLength(2);
  });

  it("bulk: one email per household with email, counted, and the queue shows it", async () => {
    const { ctx, household } = await setUp();
    await household("Arora family", "arora@example.com");
    await household("Bose family", "bose@example.com");
    const noMail = await household("Chopra family");

    const invites = await bulkSend(
      ctx,
      bulkSendSchema.parse({ type: "INVITE", filter: { side: "BRIDE" } }),
    );
    expect(invites).toMatchObject({
      matched: 3,
      queued: 2,
      withoutEmail: 1,
      skipped: 0,
    });
    expect(invites.jobId).toMatch(/^[0-9a-f]{24}$/);
    const jobs = await emailJobs(ctx.weddingId);
    expect(jobs.map((job) => job.payload.to).sort()).toEqual([
      "arora@example.com",
      "bose@example.com",
    ]);
    expect((await getGuest(ctx, noMail.id)).inviteStatus).toBe("NOT_SENT");

    // Reminders right away: everyone was just invited, so all go once...
    const first = await bulkSend(
      ctx,
      bulkSendSchema.parse({ type: "REMINDER", filter: {} }),
    );
    expect(first).toMatchObject({ queued: 2, withoutEmail: 1, skipped: 0 });
    // ...and again: all within 3 days, so none.
    const again = await bulkSend(
      ctx,
      bulkSendSchema.parse({ type: "REMINDER", filter: {} }),
    );
    expect(again).toMatchObject({ jobId: null, queued: 0, skipped: 2 });

    const queue = await emailQueue(ctx);
    expect(queue).toMatchObject({
      queued: 4,
      sentToday: 0,
      dailyLimit: 450,
      failedCount: 0,
      failed: [],
    });
  });
});
