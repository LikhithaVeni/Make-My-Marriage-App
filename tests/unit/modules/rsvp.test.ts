import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema } from "@/modules/events";
import {
  createGuest,
  createGuestSchema,
  getGuest,
  rsvpSummary,
} from "@/modules/guests";
import { openInvitation, rsvpSchema, submitRsvp } from "@/modules/invitations";
import { updateWedding, updateWeddingSchema } from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD key flow F6 and "RSVP per event"; API Design `PUT
// /public/i/{token}/rsvp`; Database Design "guests" rules; decision 87.

vi.setConfig({ testTimeout: 60_000 });

const id = "66d200000000000000000001";

describe("what an answer may say", () => {
  it("attending needs people; each event once; nothing extra", () => {
    const ok = (responses: unknown) =>
      rsvpSchema.safeParse({ responses }).success;
    expect(ok([{ eventId: id, status: "ATTENDING", count: 2 }])).toBe(true);
    expect(ok([{ eventId: id, status: "NOT_ATTENDING", count: 0 }])).toBe(true);
    expect(ok([{ eventId: id, status: "ATTENDING", count: 0 }])).toBe(false);
    expect(ok([{ eventId: id, status: "ATTENDING", count: 2.5 }])).toBe(false);
    expect(ok([{ eventId: id, status: "MAYBE", count: 1 }])).toBe(false);
    expect(ok([])).toBe(false);
    expect(
      ok([
        { eventId: id, status: "ATTENDING", count: 1 },
        { eventId: id.toUpperCase(), status: "NOT_ATTENDING", count: 0 },
      ]),
    ).toBe(false);
    expect(
      ok([{ eventId: id, status: "ATTENDING", count: 1, note: "hi" }]),
    ).toBe(false);
  });

  it("the cutoff is a real date, or empty to remove it", () => {
    expect(updateWeddingSchema.safeParse({ rsvpCutoff: "" }).success).toBe(
      true,
    );
    expect(
      updateWeddingSchema.safeParse({ rsvpCutoff: "2028-01-15" }).success,
    ).toBe(true);
    for (const bad of ["2028-02-30", "15/01/2028", "soon"]) {
      expect(updateWeddingSchema.safeParse({ rsvpCutoff: bad }).success).toBe(
        false,
      );
    }
  });
});

describe.skipIf(!TEST_DB_URI)("answering", () => {
  let db: Awaited<ReturnType<typeof startTestDb>> | undefined;
  beforeAll(async () => {
    db = await startTestDb("rsvp");
  }, 120_000);
  afterAll(async () => {
    await db?.stop();
  });

  async function setUp() {
    const mongoose = await connectDb();
    const userId = randomBytes(12).toString("hex");
    const { insertedId } = await mongoose.connection
      .db!.collection("weddings")
      .insertOne({
        brideName: "Likhitha",
        groomName: "Kaushik",
        title: "KaLi's era",
        date: "2028-01-28",
        city: "Hyderabad",
        slug: `kali-${randomBytes(4).toString("hex")}`,
        tagline: "invite you to celebrate with us",
        website: { published: false, showEventsPublicly: false },
        proPasswordVersion: 0,
        guestUploadCap: 100,
        storageBytes: 0,
        createdBy: userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    const weddingId = insertedId.toString();
    // The creator is the wedding's Admin, for notifications.
    await mongoose.connection.db!.collection("memberships").insertOne({
      userId: new mongoose.Types.ObjectId(userId),
      weddingId: insertedId,
      role: "ADMIN",
      createdAt: new Date(),
    });
    const ctx: WeddingContext = { userId, weddingId, role: "ADMIN" };
    const event = async (name: string, day: string) =>
      (
        await createEvent(
          ctx,
          createEventSchema.parse({
            name,
            startAt: `2028-01-${day}T19:00:00+05:30`,
            endAt: `2028-01-${day}T23:00:00+05:30`,
            venue: { name: "Hall", address: "Road" },
          }),
        )
      ).id;
    const sangeet = await event("Sangeet", "27");
    const pelli = await event("Pelli", "28");
    const haldi = await event("Haldi", "26");
    const household = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Sharma family",
        phone: "9876543210",
        side: "GROOM",
        allowedCount: 4,
        invitedEventIds: [sangeet, pelli],
      }),
    );
    const token = household.inviteUrl.split("/i/")[1]!;
    return { ctx, sangeet, pelli, haldi, household, token, userId };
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

  const answer = (
    eventId: string,
    status: "ATTENDING" | "NOT_ATTENDING",
    count: number,
  ) => rsvpSchema.parse({ responses: [{ eventId, status, count }] });

  it("saves answers per event, keeps the others, and the organisers see them", async () => {
    const { ctx, sangeet, pelli, household, token } = await setUp();
    let view = await openInvitation(token);
    expect(view?.events.map((e) => e.rsvp)).toEqual([
      { status: "PENDING", count: null },
      { status: "PENDING", count: null },
    ]);
    expect(view).toMatchObject({ rsvpOpen: true, rsvpEditableUntil: null });

    view = await submitRsvp(token, answer(pelli, "ATTENDING", 3));
    expect(view?.events.map((e) => [e.name, e.rsvp])).toEqual([
      ["Sangeet", { status: "PENDING", count: null }],
      ["Pelli", { status: "ATTENDING", count: 3 }],
    ]);
    // Sangeet answered later: Pelli keeps its answer.
    await submitRsvp(token, answer(sangeet, "NOT_ATTENDING", 0));
    const saved = await getGuest(ctx, household.id);
    expect(saved.rsvp.map((r) => [r.eventName, r.status, r.count])).toEqual([
      ["Sangeet", "NOT_ATTENDING", 0],
      ["Pelli", "ATTENDING", 3],
    ]);
    // A guest's answer isn't an organiser's edit.
    expect(saved.updatedAt).toBe(household.updatedAt);
  });

  it("refuses more people than invited, events not invited, unknown links", async () => {
    const { pelli, haldi, token } = await setUp();
    const over = await failure(
      submitRsvp(token, answer(pelli, "ATTENDING", 5)),
    );
    expect(over).toMatchObject({
      code: "COUNT_EXCEEDS_ALLOWED",
      httpStatus: 400,
      message: "Your invitation is for 4 people.",
    });
    const notInvited = await failure(
      submitRsvp(token, answer(haldi, "ATTENDING", 1)),
    );
    expect(notInvited).toMatchObject({
      code: "EVENT_NOT_INVITED",
      httpStatus: 403,
    });
    expect(
      await submitRsvp("A".repeat(43), answer(pelli, "ATTENDING", 1)),
    ).toBe(null);
  });

  it("closes after the cutoff day, in India", async () => {
    const { ctx, pelli, token } = await setUp();
    await updateWedding(ctx, { rsvpCutoff: "2028-01-15" });
    // The cutoff day itself is still open (23:00 in India).
    const lastEvening = new Date("2028-01-15T17:30:00Z");
    await expect(
      submitRsvp(token, answer(pelli, "ATTENDING", 2), lastEvening),
    ).resolves.not.toBeNull();
    const nextMorning = new Date("2028-01-15T18:31:00Z");
    const closed = await failure(
      submitRsvp(token, answer(pelli, "ATTENDING", 1), nextMorning),
    );
    expect(closed).toMatchObject({ code: "RSVP_CLOSED", httpStatus: 409 });
    expect(closed.message).toContain("15 January 2028");
    // The cutoff can't be after the wedding.
    const late = await failure(
      updateWedding(ctx, { rsvpCutoff: "2028-02-01" }),
    );
    expect(late.details?.fields).toEqual({
      rsvpCutoff: "The RSVP cutoff must be on or before the wedding date",
    });
    await updateWedding(ctx, { rsvpCutoff: "" });
    expect((await openInvitation(token))?.rsvpEditableUntil).toBeNull();
  });

  it("tells the Admins and logs it as the household, only when something changes", async () => {
    const { ctx, pelli, sangeet, token, userId } = await setUp();
    await submitRsvp(token, answer(pelli, "ATTENDING", 3));
    await submitRsvp(token, answer(pelli, "ATTENDING", 3)); // the same again
    await submitRsvp(
      token,
      rsvpSchema.parse({
        responses: [
          { eventId: pelli, status: "ATTENDING", count: 2 },
          { eventId: sangeet, status: "NOT_ATTENDING", count: 0 },
        ],
      }),
    );
    const mongoose = await connectDb();
    const db = mongoose.connection.db!;
    const weddingId = new mongoose.Types.ObjectId(ctx.weddingId);
    const notices = await db
      .collection("notifications")
      .find({ weddingId, type: "RSVP_RECEIVED" })
      .sort({ _id: 1 })
      .toArray();
    expect(notices.map((n) => [n.title, n.body])).toEqual([
      ["Sharma family answered", "Coming to 'Pelli' (3 people)"],
      [
        "Sharma family changed their RSVP",
        "Coming to 'Pelli' (2 people), not coming to 'Sangeet'",
      ],
    ]);
    expect(notices.every((n) => n.recipientId.toString() === userId)).toBe(
      true,
    );
    const log = await db
      .collection("activityLog")
      .find({ weddingId, action: "RSVP" })
      .sort({ _id: 1 })
      .toArray();
    expect(log.map((entry) => entry.summary)).toEqual([
      "Sharma family answered: coming to 'Pelli' (3 people)",
      "Sharma family changed their answer: coming to 'Pelli' (2 people), not coming to 'Sangeet'",
    ]);
    expect(log[0]!.actor).toMatchObject({
      kind: "GUEST",
      name: "Sharma family",
    });
  });

  it("sums up for the dashboard: replied, waiting, people per event", async () => {
    const { ctx, sangeet, pelli, token } = await setUp();
    const other = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Rao family",
        phone: "9876500077",
        side: "BRIDE",
        allowedCount: 2,
        invitedEventIds: [pelli],
      }),
    );
    expect(await rsvpSummary(ctx)).toMatchObject({ replied: 0, pending: 2 });
    // Sharma answers one of two events: still waiting.
    await submitRsvp(token, answer(pelli, "ATTENDING", 3));
    await submitRsvp(
      other.inviteUrl.split("/i/")[1]!,
      answer(pelli, "ATTENDING", 2),
    );
    const summary = await rsvpSummary(ctx);
    expect(summary).toMatchObject({ replied: 1, pending: 1 });
    expect(
      Object.fromEntries(
        summary.byEvent.map((e) => [e.name, e.attendingPeople]),
      ),
    ).toEqual({ Haldi: 0, Sangeet: 0, Pelli: 5 });
    await submitRsvp(token, answer(sangeet, "NOT_ATTENDING", 0));
    expect(await rsvpSummary(ctx)).toMatchObject({ replied: 2, pending: 0 });
  });
});
