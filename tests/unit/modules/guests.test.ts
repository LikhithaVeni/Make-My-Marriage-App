import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema, deleteEvent } from "@/modules/events";
import {
  bulkEvents,
  bulkEventsSchema,
  createGuest,
  createGuestSchema,
  deleteGuest,
  getGuest,
  guestEventLinks,
  guestStats,
  guestsPolicy,
  guestTotals,
  listGuests,
  listGuestsQuerySchema,
  regenerateToken,
  updateGuest,
  updateGuestSchema,
} from "@/modules/guests";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { authorize, type Role, type WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD "Guests, invitations and RSVP", key flow F5; API Design "Guests";
// Database Design "guests"; decision 80.

vi.setConfig({ testTimeout: 60_000 });

describe("guest schemas and policy", () => {
  const valid = {
    name: "Ramesh Sharma family",
    phone: "098765 43210",
    email: "  Ramesh@Example.com ",
    side: "GROOM",
    allowedCount: 4,
    invitedEventIds: ["66d200000000000000000001", "66D200000000000000000001"],
  };

  it("normalises phone and email, and drops a repeated event", () => {
    const input = createGuestSchema.parse(valid);
    expect(input).toMatchObject({
      phone: "+919876543210",
      email: "ramesh@example.com",
      invitedEventIds: ["66d200000000000000000001"],
    });
  });

  it("needs a name, phone, side, 1–20 people and at least one event", () => {
    for (const [field, value] of [
      ["name", " "],
      ["phone", "12345"],
      ["side", "BOTH"],
      ["allowedCount", 0],
      ["allowedCount", 21],
      ["allowedCount", 2.5],
      ["invitedEventIds", []],
      ["email", "not-an-email"],
    ] as const) {
      const result = createGuestSchema.safeParse({ ...valid, [field]: value });
      expect(result.success, `${field}=${String(value)}`).toBe(false);
    }
    expect(updateGuestSchema.safeParse({}).success).toBe(false);
    expect(updateGuestSchema.parse({ email: "" })).toEqual({ email: "" });
  });

  it("filters by RSVP only for an event; bulk needs a change", () => {
    expect(listGuestsQuerySchema.safeParse({ rsvp: "PENDING" }).success).toBe(
      false,
    );
    expect(
      listGuestsQuerySchema.parse({
        rsvp: "PENDING",
        eventId: "66d200000000000000000001",
      }),
    ).toMatchObject({ sort: "name", limit: 50 });
    const id = "66d200000000000000000001";
    expect(bulkEventsSchema.safeParse({ guestIds: [id] }).success).toBe(false);
    expect(
      bulkEventsSchema.safeParse({ guestIds: [id], add: [id], remove: [id] })
        .success,
    ).toBe(false);
  });

  it("lets Managers add and edit; only Admins delete, import, regenerate", () => {
    const can = (role: Role, action: keyof typeof guestsPolicy) => {
      try {
        authorize(
          { userId: "u", emailVerified: true, weddingId: "w", role },
          guestsPolicy,
          action,
        );
        return true;
      } catch {
        return false;
      }
    };
    for (const action of [
      "guests.list",
      "guests.create",
      "guests.update",
      "guests.bulkEvents",
    ] as const) {
      expect([can("ADMIN", action), can("MANAGER", action)]).toEqual([
        true,
        true,
      ]);
      expect(can("PHOTOGRAPHER", action)).toBe(false);
    }
    for (const action of [
      "guests.delete",
      "guests.import",
      "guests.regenerateToken",
    ] as const) {
      expect([can("ADMIN", action), can("MANAGER", action)]).toEqual([
        true,
        false,
      ]);
    }
  });
});

let db: Awaited<ReturnType<typeof startTestDb>> | undefined;

beforeAll(async () => {
  if (!TEST_DB_URI) return;
  db = await startTestDb("guests");
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

const objectId = () => randomBytes(12).toString("hex");
const context = (): WeddingContext => ({
  userId: objectId(),
  weddingId: objectId(),
  role: "ADMIN",
});

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error("Expected an AppError");
}

const event = async (ctx: WeddingContext, name: string, day = "26") =>
  (
    await createEvent(
      ctx,
      createEventSchema.parse({
        name,
        startAt: `2028-01-${day}T10:00:00+05:30`,
        endAt: `2028-01-${day}T14:00:00+05:30`,
        venue: { name: "Hall", address: "Road" },
      }),
    )
  ).id;

let phoneSeq = 0;
const guest = (ctx: WeddingContext, input: Record<string, unknown>) =>
  createGuest(
    ctx,
    createGuestSchema.parse({
      phone: `98765${String(++phoneSeq).padStart(5, "0")}`,
      side: "BRIDE",
      allowedCount: 2,
      ...input,
    }),
  );

/** Writes an RSVP straight to the database (the RSVP page comes later). */
async function answer(
  guestId: string,
  eventId: string,
  status: "ATTENDING" | "NOT_ATTENDING",
  count: number,
) {
  const mongoose = await connectDb();
  await mongoose.connection
    .db!.collection("guests")
    .updateOne({ _id: new mongoose.Types.ObjectId(guestId) }, {
      $push: {
        rsvp: {
          eventId: new mongoose.Types.ObjectId(eventId),
          status,
          count,
          respondedAt: new Date(),
        },
      },
    } as never);
}

describe.skipIf(!TEST_DB_URI)("guests service", () => {
  it("adds a household with its own link, Not sent, every event Pending", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const pelli = await event(ctx, "Pelli", "28");
    const added = await guest(ctx, {
      name: "Ramesh Sharma family",
      phone: "+91 98765 43210",
      email: "Ramesh@Example.com",
      side: "GROOM",
      allowedCount: 4,
      invitedEventIds: [haldi, pelli],
      notes: "Coming from Pune",
    });
    expect(added).toMatchObject({
      name: "Ramesh Sharma family",
      phone: "+919876543210",
      email: "ramesh@example.com",
      side: "GROOM",
      allowedCount: 4,
      inviteStatus: "NOT_SENT",
      invitedEvents: [
        { id: haldi, name: "Haldi" },
        { id: pelli, name: "Pelli" },
      ],
      rsvp: [
        { eventId: haldi, status: "PENDING", count: null },
        { eventId: pelli, status: "PENDING", count: null },
      ],
    });
    // PRD: `/i/<token>`, 32 random bytes as base64url (43 characters).
    expect(added.inviteUrl).toMatch(/\/i\/[\w-]{43}$/);
    expect(await getGuest(ctx, added.id)).toEqual(added);
  });

  it("refuses a phone already on the list, however it's typed", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const first = await guest(ctx, {
      name: "Sharma family",
      phone: "98765 11111",
      invitedEventIds: [haldi],
    });
    const err = await failure(
      guest(ctx, {
        name: "Another Sharma",
        phone: "+91-98765-11111",
        invitedEventIds: [haldi],
      }),
    );
    expect(err).toMatchObject({
      code: "PHONE_EXISTS",
      httpStatus: 409,
      details: { guestId: first.id },
    });
    // Another wedding may have the same number.
    const other = context();
    await guest(other, {
      name: "Sharma family",
      phone: "98765 11111",
      invitedEventIds: [await event(other, "Haldi")],
    });
  });

  it("only invites to this wedding's events", async () => {
    const ctx = context();
    const theirs = await event(context(), "Sangeet");
    const err = await failure(
      guest(ctx, { name: "Rao family", invitedEventIds: [theirs] }),
    );
    expect(err).toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fields: { invitedEventIds: expect.any(String) } },
    });
  });

  it("lists by name with search, filters and paging; only this wedding's", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const sangeet = await event(ctx, "Sangeet", "27");
    const reddy = await guest(ctx, {
      name: "Reddy family",
      phone: "99000 12345",
      side: "GROOM",
      invitedEventIds: [haldi, sangeet],
    });
    await guest(ctx, {
      name: "anand & family",
      email: "anand@example.com",
      invitedEventIds: [haldi],
    });
    const kapoor = await guest(ctx, {
      name: "Kapoor family",
      invitedEventIds: [sangeet],
    });
    const elsewhere = context();
    await guest(elsewhere, {
      name: "Elsewhere family",
      invitedEventIds: [await event(elsewhere, "Haldi")],
    });
    await answer(reddy.id, sangeet, "ATTENDING", 2);
    await answer(kapoor.id, sangeet, "NOT_ATTENDING", 0);

    const names = async (query: Record<string, string> = {}) =>
      (await listGuests(ctx, listGuestsQuerySchema.parse(query))).guests.map(
        (g) => g.name,
      );
    // Case doesn't change the order.
    expect(await names()).toEqual([
      "anand & family",
      "Kapoor family",
      "Reddy family",
    ]);
    expect(await names({ q: "kap" })).toEqual(["Kapoor family"]);
    expect(await names({ q: "12345" })).toEqual(["Reddy family"]);
    expect(await names({ q: ".*" })).toEqual([]);
    expect(await names({ side: "GROOM" })).toEqual(["Reddy family"]);
    expect(await names({ eventId: haldi })).toEqual([
      "anand & family",
      "Reddy family",
    ]);
    expect(await names({ noEmail: "true" })).toEqual([
      "Kapoor family",
      "Reddy family",
    ]);
    expect(await names({ inviteStatus: "SENT" })).toEqual([]);
    expect(await names({ eventId: sangeet, rsvp: "ATTENDING" })).toEqual([
      "Reddy family",
    ]);
    expect(await names({ eventId: sangeet, rsvp: "NOT_ATTENDING" })).toEqual([
      "Kapoor family",
    ]);
    expect(await names({ eventId: haldi, rsvp: "PENDING" })).toEqual([
      "anand & family",
      "Reddy family",
    ]);
    expect(await names({ eventId: sangeet, rsvp: "PENDING" })).toEqual([]);

    const first = await listGuests(
      ctx,
      listGuestsQuerySchema.parse({ limit: "2" }),
    );
    expect(first.guests).toHaveLength(2);
    const second = await listGuests(
      ctx,
      listGuestsQuerySchema.parse({ limit: "2", cursor: first.nextCursor! }),
    );
    expect(second.guests.map((g) => g.name)).toEqual(["Reddy family"]);
    expect(second.nextCursor).toBeNull();
    expect(
      await failure(
        listGuests(ctx, listGuestsQuerySchema.parse({ cursor: "nonsense" })),
      ),
    ).toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("edits; taking an event off drops its answer; can't go under a confirmed count", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const sangeet = await event(ctx, "Sangeet", "27");
    const household = await guest(ctx, {
      name: "Iyer family",
      email: "iyer@example.com",
      allowedCount: 5,
      invitedEventIds: [haldi, sangeet],
    });
    await answer(household.id, haldi, "ATTENDING", 4);
    await answer(household.id, sangeet, "ATTENDING", 2);

    expect(
      await failure(
        updateGuest(
          ctx,
          household.id,
          updateGuestSchema.parse({ allowedCount: 3 }),
        ),
      ),
    ).toMatchObject({
      code: "VALIDATION_FAILED",
      details: {
        fields: {
          allowedCount: "4 people already said they're coming to Haldi",
        },
      },
    });

    const edited = await updateGuest(
      ctx,
      household.id,
      updateGuestSchema.parse({
        name: "Iyer family (Chennai)",
        email: "",
        allowedCount: 3,
        invitedEventIds: [sangeet],
      }),
    );
    expect(edited).toMatchObject({
      name: "Iyer family (Chennai)",
      email: null,
      allowedCount: 3,
      invitedEvents: [{ id: sangeet, name: "Sangeet" }],
      rsvp: [{ eventId: sangeet, status: "ATTENDING", count: 2 }],
    });

    // Changing to another household's phone is refused.
    const other = await guest(ctx, {
      name: "Menon family",
      invitedEventIds: [haldi],
    });
    expect(
      await failure(
        updateGuest(
          ctx,
          household.id,
          updateGuestSchema.parse({ phone: other.phone }),
        ),
      ),
    ).toMatchObject({ code: "PHONE_EXISTS", details: { guestId: other.id } });
    // Keeping its own phone is fine.
    await updateGuest(
      ctx,
      household.id,
      updateGuestSchema.parse({ phone: edited.phone, notes: "Vegetarian" }),
    );
  });

  it("keeps other weddings' households out of reach", async () => {
    const ctx = context();
    const household = await guest(ctx, {
      name: "Private family",
      invitedEventIds: [await event(ctx, "Haldi")],
    });
    const outsider = context();
    for (const attempt of [
      () => getGuest(outsider, household.id),
      () => updateGuest(outsider, household.id, { name: "Hacked" }),
      () => deleteGuest(outsider, household.id),
      () => regenerateToken(outsider, household.id),
      () => getGuest(ctx, "not-an-id"),
    ]) {
      expect(await failure(attempt())).toMatchObject({
        code: "NOT_FOUND",
        httpStatus: 404,
      });
    }
    const result = await bulkEvents(outsider, {
      guestIds: [household.id],
      add: [await event(outsider, "Sangeet")],
      remove: [],
    });
    expect(result).toEqual({ updated: 0, skipped: 0 });
    expect((await getGuest(ctx, household.id)).invitedEvents).toHaveLength(1);
  });

  it("a new link replaces the old one; delete removes the household", async () => {
    const ctx = context();
    const household = await guest(ctx, {
      name: "Forwarded family",
      invitedEventIds: [await event(ctx, "Haldi")],
    });
    const renewed = await regenerateToken(ctx, household.id);
    expect(renewed.inviteUrl).not.toBe(household.inviteUrl);
    expect(renewed.inviteUrl).toMatch(/\/i\/[\w-]{43}$/);
    await deleteGuest(ctx, household.id);
    expect(await failure(getGuest(ctx, household.id))).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("adds many to an event, and takes them off without leaving any with none", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const sangeet = await event(ctx, "Sangeet", "27");
    const a = await guest(ctx, { name: "A family", invitedEventIds: [haldi] });
    const b = await guest(ctx, {
      name: "B family",
      invitedEventIds: [haldi, sangeet],
    });
    await answer(b.id, haldi, "ATTENDING", 1);

    expect(
      await bulkEvents(ctx, {
        guestIds: [a.id, b.id],
        add: [sangeet],
        remove: [],
      }),
    ).toEqual({ updated: 1, skipped: 0 });
    expect(
      (await getGuest(ctx, a.id)).invitedEvents.map((e) => e.name),
    ).toEqual(["Haldi", "Sangeet"]);

    // Off Haldi: both still have Sangeet, and B's Haldi answer goes.
    expect(
      await bulkEvents(ctx, {
        guestIds: [a.id, b.id],
        add: [],
        remove: [haldi],
      }),
    ).toEqual({ updated: 2, skipped: 0 });
    expect((await getGuest(ctx, b.id)).rsvp).toEqual([
      expect.objectContaining({ eventId: sangeet, status: "PENDING" }),
    ]);
    // Off Sangeet too would leave none: skipped.
    expect(
      await bulkEvents(ctx, {
        guestIds: [a.id, b.id],
        add: [],
        remove: [sangeet],
      }),
    ).toEqual({ updated: 0, skipped: 2 });
    expect(
      await failure(
        bulkEvents(ctx, {
          guestIds: [a.id],
          add: [await event(context(), "Theirs")],
          remove: [],
        }),
      ),
    ).toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("counts households, people, sides and RSVPs per event", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const sangeet = await event(ctx, "Sangeet", "27");
    const a = await guest(ctx, {
      name: "A family",
      side: "BRIDE",
      allowedCount: 4,
      email: "a@example.com",
      invitedEventIds: [haldi, sangeet],
    });
    const b = await guest(ctx, {
      name: "B family",
      side: "GROOM",
      allowedCount: 3,
      invitedEventIds: [sangeet],
    });
    await answer(a.id, sangeet, "ATTENDING", 3);
    await answer(b.id, sangeet, "NOT_ATTENDING", 0);

    expect(await guestTotals(ctx)).toMatchObject({ households: 2, people: 7 });
    expect((await guestTotals(ctx)).invitations).toMatchObject({
      notSent: 2,
      sent: 0,
      opened: 0,
    });
    expect(await guestTotals(context())).toEqual({
      households: 0,
      people: 0,
      invitations: { notSent: 0, sent: 0, opened: 0, noEmail: 0 },
    });
    const stats = await guestStats(ctx);
    expect(stats).toMatchObject({
      households: 2,
      people: 7,
      bySide: {
        BRIDE: { households: 1, people: 4 },
        GROOM: { households: 1, people: 3 },
      },
      byInviteStatus: { NOT_SENT: 2, SENT: 0, OPENED: 0 },
      noEmail: 1,
    });
    expect(stats.events).toEqual([
      {
        eventId: haldi,
        name: "Haldi",
        households: 1,
        people: 4,
        attending: { households: 0, people: 0 },
        notAttending: 0,
        pending: 1,
      },
      {
        eventId: sangeet,
        name: "Sangeet",
        households: 2,
        people: 7,
        attending: { households: 1, people: 3 },
        notAttending: 1,
        pending: 0,
      },
    ]);
  });

  it("deleting an event takes it off invitations and answers", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const sangeet = await event(ctx, "Sangeet", "27");
    const household = await guest(ctx, {
      name: "Event family",
      invitedEventIds: [haldi, sangeet],
    });
    await answer(household.id, haldi, "ATTENDING", 2);
    expect(await guestEventLinks.check(ctx, haldi)).toEqual({
      willUnlink: { tasks: 0, paidExpenses: 0, photos: 0, guests: 1 },
    });
    await deleteEvent(ctx, haldi, [guestEventLinks]);
    const after = await getGuest(ctx, household.id);
    expect(after.invitedEvents.map((e) => e.name)).toEqual(["Sangeet"]);
    expect(after.rsvp).toEqual([
      expect.objectContaining({ eventId: sangeet, status: "PENDING" }),
    ]);
  });
});
