import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema } from "@/modules/events";
import { publicWebsite } from "@/modules/invitations";
import {
  getWedding,
  updateWebsite,
  updateWebsiteSchema,
  weddingBySlug,
  weddingPolicy,
} from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import type { WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD "Wedding website", key flow F9; API Design `PATCH /wedding/website`
// and `GET /public/w/{slug}`; decision 85.

vi.setConfig({ testTimeout: 60_000 });

describe("website settings", () => {
  it("only Admins publish; a change must say what", () => {
    expect(weddingPolicy["website.update"]).toEqual(["ADMIN"]);
    expect(updateWebsiteSchema.safeParse({}).success).toBe(false);
    expect(updateWebsiteSchema.safeParse({ published: "yes" }).success).toBe(
      false,
    );
    expect(
      updateWebsiteSchema.safeParse({ published: true, theme: "dark" }).success,
    ).toBe(false);
    expect(updateWebsiteSchema.parse({ showEventsPublicly: true })).toEqual({
      showEventsPublicly: true,
    });
  });

  it("an address that can't be a wedding's finds nothing", async () => {
    for (const slug of ["", "UPPER", "a", "has space", "x".repeat(81)]) {
      expect(await weddingBySlug(slug)).toBeNull();
      expect(await publicWebsite(slug)).toBeNull();
    }
  });
});

describe.skipIf(!TEST_DB_URI)("the public website", () => {
  let db: Awaited<ReturnType<typeof startTestDb>> | undefined;
  beforeAll(async () => {
    db = await startTestDb("website");
  }, 120_000);
  afterAll(async () => {
    await db?.stop();
  });

  async function wedding(): Promise<WeddingContext & { slug: string }> {
    const mongoose = await connectDb();
    const userId = randomBytes(12).toString("hex");
    const slug = `kali-${randomBytes(4).toString("hex")}`;
    const { insertedId } = await mongoose.connection
      .db!.collection("weddings")
      .insertOne({
        brideName: "Likhitha",
        groomName: "Kaushik",
        title: "KaLi's era",
        date: "2028-01-28",
        city: "Hyderabad",
        slug,
        description: "Two families, one celebration.",
        tagline: "invite you to celebrate with us",
        website: { published: false, showEventsPublicly: false },
        proPasswordVersion: 0,
        guestUploadCap: 100,
        storageBytes: 0,
        createdBy: userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    return { userId, weddingId: insertedId.toString(), role: "ADMIN", slug };
  }

  it("says coming soon until published; organisers see a preview", async () => {
    const ctx = await wedding();
    expect(await publicWebsite(ctx.slug)).toEqual({
      published: false,
      title: "KaLi's era",
    });
    // Signed in to another wedding: still coming soon.
    expect(
      await publicWebsite(ctx.slug, {
        weddingId: randomBytes(12).toString("hex"),
      }),
    ).toEqual({ published: false, title: "KaLi's era" });
    expect(
      await publicWebsite(ctx.slug, { weddingId: ctx.weddingId }),
    ).toMatchObject({ published: true, preview: true });

    await updateWebsite(ctx, { published: true });
    expect(await publicWebsite(ctx.slug)).toEqual({
      published: true,
      title: "KaLi's era",
      brideName: "Likhitha",
      groomName: "Kaushik",
      monogram: "LK",
      tagline: "invite you to celebrate with us",
      description: "Two families, one celebration.",
      date: "2028-01-28",
      city: "Hyderabad",
      events: null,
      preview: false,
    });
  });

  it("lists event names and dates only when an Admin says so, never venues", async () => {
    const ctx = await wedding();
    for (const [name, day] of [
      ["Pelli", "28"],
      ["Sangeet", "27"],
    ] as const) {
      await createEvent(
        ctx,
        createEventSchema.parse({
          name,
          startAt: `2028-01-${day}T19:00:00+05:30`,
          endAt: `2028-01-${day}T23:00:00+05:30`,
          venue: { name: "Secret Hall", address: "12 Quiet Road" },
          dressCode: "Silk",
        }),
      );
    }
    await updateWebsite(ctx, { published: true, showEventsPublicly: true });
    const site = await publicWebsite(ctx.slug);
    expect(site).toMatchObject({
      events: [
        { name: "Sangeet", date: "2028-01-27" },
        { name: "Pelli", date: "2028-01-28" },
      ],
    });
    const json = JSON.stringify(site);
    for (const secret of [
      "Secret Hall",
      "Quiet Road",
      "Silk",
      "19:00",
      "T13",
    ]) {
      expect(json).not.toContain(secret);
    }

    await updateWebsite(ctx, { showEventsPublicly: false });
    expect(await publicWebsite(ctx.slug)).toMatchObject({ events: null });
    expect((await getWedding(ctx)).website).toEqual({
      published: true,
      showEventsPublicly: false,
    });
  });

  it("records publishing in Activity, once per real change", async () => {
    const ctx = await wedding();
    await updateWebsite(ctx, { published: true });
    await updateWebsite(ctx, { published: true });
    await updateWebsite(ctx, { published: false, showEventsPublicly: true });
    const mongoose = await connectDb();
    const lines = (
      await mongoose.connection
        .db!.collection("activityLog")
        .find({ weddingId: new mongoose.Types.ObjectId(ctx.weddingId) })
        .sort({ _id: 1 })
        .toArray()
    ).map((entry) => entry.summary as string);
    expect(lines.filter((line) => line.includes("website"))).toHaveLength(3);
    expect(lines.join("\n")).toContain("published the wedding website");
    expect(lines.join("\n")).toContain("unpublished the wedding website");
    expect(lines.join("\n")).toContain(
      "listed the events on the public website",
    );
  });
});
