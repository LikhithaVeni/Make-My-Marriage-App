import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema } from "@/modules/events";
import { createGuest, createGuestSchema, getGuest } from "@/modules/guests";
import { openInvitation } from "@/modules/invitations";
import { connectDb } from "@/platform/db";
import type { WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD "Invitation page" and key flow F5 step 5 / F6 step 1; API Design
// `GET /public/i/{token}`; decision 82.

vi.setConfig({ testTimeout: 60_000 });

describe("opening an invitation without a database", () => {
  it("refuses malformed links before looking anything up", async () => {
    for (const token of ["", "short", "x".repeat(44), `${"a".repeat(42)}!`]) {
      expect(await openInvitation(token)).toBeNull();
    }
  });
});

describe.skipIf(!TEST_DB_URI)("opening an invitation", () => {
  let db: Awaited<ReturnType<typeof startTestDb>> | undefined;
  beforeAll(async () => {
    db = await startTestDb("invitations");
  }, 120_000);
  afterAll(async () => {
    await db?.stop();
  });

  /** A wedding document, as creating one through the wedding module would. */
  async function wedding(): Promise<WeddingContext> {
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
    return { userId, weddingId: insertedId.toString(), role: "ADMIN" };
  }

  const event = async (
    ctx: WeddingContext,
    name: string,
    day: string,
    extra: Record<string, unknown> = {},
  ) =>
    (
      await createEvent(
        ctx,
        createEventSchema.parse({
          name,
          startAt: `2028-01-${day}T19:00:00+05:30`,
          endAt: `2028-01-${day}T23:00:00+05:30`,
          venue: { name: "Grand Ballroom", address: "HITEC City, Hyderabad" },
          ...extra,
        }),
      )
    ).id;

  const tokenOf = (inviteUrl: string) => inviteUrl.split("/i/")[1]!;

  it("shows the household only its own events, with guest details only", async () => {
    const ctx = await wedding();
    const pelli = await event(ctx, "Pelli", "28", {
      dressCode: "Traditional silk",
      instructions: "Parking at gate 2",
      muhurthamAt: "2028-01-28T22:24:00+05:30",
      livestreamUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    });
    const sangeet = await event(ctx, "Sangeet", "27");
    await event(ctx, "Haldi", "26");
    const household = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Sharma family",
        phone: "9876543210",
        email: "sharma@example.com",
        side: "GROOM",
        allowedCount: 4,
        invitedEventIds: [pelli, sangeet],
      }),
    );

    const view = await openInvitation(tokenOf(household.inviteUrl));
    expect(view).toMatchObject({
      household: { name: "Sharma family", allowedCount: 4 },
      wedding: {
        title: "KaLi's era",
        brideName: "Likhitha",
        groomName: "Kaushik",
        monogram: "LK",
        tagline: "invite you to celebrate with us",
        date: "2028-01-28",
        city: "Hyderabad",
      },
      preview: false,
    });
    expect(view!.events.map((e) => e.name)).toEqual(["Sangeet", "Pelli"]);
    expect(view!.events[1]).toEqual({
      id: pelli,
      name: "Pelli",
      startAt: "2028-01-28T13:30:00.000Z",
      endAt: "2028-01-28T17:30:00.000Z",
      muhurthamAt: "2028-01-28T16:54:00.000Z",
      venue: {
        name: "Grand Ballroom",
        address: "HITEC City, Hyderabad",
        mapUrl: expect.stringContaining("google.com/maps"),
      },
      dressCode: "Traditional silk",
      instructions: "Parking at gate 2",
      rsvp: { status: "PENDING", count: null },
    });
    // Nothing private: no phone, email, token or organiser-only links.
    const json = JSON.stringify(view);
    for (const secret of [
      "9876543210",
      "sharma@example.com",
      "uploadUrl",
      "livestream",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it("marks the first open by a guest only, once", async () => {
    const ctx = await wedding();
    const pelli = await event(ctx, "Pelli", "28");
    const household = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Rao family",
        phone: "9876500001",
        side: "BRIDE",
        allowedCount: 2,
        invitedEventIds: [pelli],
      }),
    );
    const token = tokenOf(household.inviteUrl);

    // The wedding's own organiser previews it: nothing recorded.
    const preview = await openInvitation(token, { weddingId: ctx.weddingId });
    expect(preview?.preview).toBe(true);
    expect((await getGuest(ctx, household.id)).inviteStatus).toBe("NOT_SENT");

    // Someone signed in to another wedding is just a guest here.
    const first = await openInvitation(token, {
      weddingId: randomBytes(12).toString("hex"),
    });
    expect(first?.preview).toBe(false);
    const opened = await getGuest(ctx, household.id);
    expect(opened.inviteStatus).toBe("OPENED");
    expect(opened.firstOpenedAt).not.toBeNull();
    // Opening isn't an organiser's edit.
    expect(opened.updatedAt).toBe(household.updatedAt);

    await openInvitation(token);
    expect((await getGuest(ctx, household.id)).firstOpenedAt).toBe(
      opened.firstOpenedAt,
    );
  });

  it("shows no events once they're all deleted, and nothing for an unknown link", async () => {
    const ctx = await wedding();
    const pelli = await event(ctx, "Pelli", "28");
    const household = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Iyer family",
        phone: "9876500002",
        side: "BRIDE",
        allowedCount: 1,
        invitedEventIds: [pelli],
      }),
    );
    const mongoose = await connectDb();
    await mongoose.connection.db!.collection("events").deleteOne({
      _id: new mongoose.Types.ObjectId(pelli),
    });
    expect(
      (await openInvitation(tokenOf(household.inviteUrl)))?.events,
    ).toEqual([]);
    expect(await openInvitation("A".repeat(43))).toBeNull();
  });
});
