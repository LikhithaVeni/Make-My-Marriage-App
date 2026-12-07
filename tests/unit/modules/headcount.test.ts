import { randomBytes } from "node:crypto";

import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema } from "@/modules/events";
import { createGuest, createGuestSchema } from "@/modules/guests";
import {
  eventHeadcount,
  headcountFileName,
  headcountPdf,
  headcountQuerySchema,
  headcountXlsx,
  type HeadcountView,
  invitationsPolicy,
  pdfSafe,
  rsvpSchema,
  submitRsvp,
} from "@/modules/invitations";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD "Per-event headcount"; API Design `GET /events/{id}/headcount?
// format=json|xlsx|pdf` and "Headcount export" (Admin, Manager); decision 88.

vi.setConfig({ testTimeout: 60_000 });

const now = new Date("2028-01-20T06:00:00Z");

function sample(households: number): HeadcountView {
  return {
    event: {
      id: "66d200000000000000000001",
      name: "Pelli (Wedding)",
      startAt: "2028-01-28T13:30:00.000Z",
      endAt: "2028-01-28T17:30:00.000Z",
      venue: { name: "Grand Ballroom", address: "HITEC City, Hyderabad" },
    },
    wedding: { title: "KaLi's era" },
    attending: Array.from({ length: households }, (_, i) => ({
      id: `66d2000000000000000001${String(i).padStart(2, "0")}`,
      name: `Family ${i + 1}`,
      side: i % 2 ? "BRIDE" : "GROOM",
      count: 2,
    })),
    totals: { households, people: households * 2 },
    notAttending: 1,
    pending: { households: 2, upTo: 7 },
  };
}

describe("headcount files", () => {
  it("is for Admins and Managers, as JSON unless asked for a file", () => {
    expect(invitationsPolicy["invitations.headcount"]).toEqual([
      "ADMIN",
      "MANAGER",
    ]);
    expect(headcountQuerySchema.parse({})).toEqual({ format: "json" });
    expect(headcountQuerySchema.parse({ format: "pdf" }).format).toBe("pdf");
    expect(headcountQuerySchema.safeParse({ format: "csv" }).success).toBe(
      false,
    );
  });

  it("names the file after the event and the day, in plain letters", () => {
    expect(headcountFileName(sample(1), "xlsx", now)).toBe(
      "headcount-pelli-wedding-2028-01-20.xlsx",
    );
    const telugu = {
      ...sample(1),
      event: { ...sample(1).event, name: "పెళ్లి" },
    };
    expect(headcountFileName(telugu, "pdf", now)).toBe(
      "headcount-event-2028-01-20.pdf",
    );
  });

  it("keeps the letters the PDF font has and marks the rest", () => {
    expect(pdfSafe("Rao family")).toEqual({
      text: "Rao family",
      replaced: false,
    });
    expect(pdfSafe("Café – “Sharma”")).toEqual({
      text: "Café – “Sharma”",
      replaced: false,
    });
    // India's time format puts a narrow space before AM/PM.
    expect(pdfSafe("7:00 PM\nnext").text).toBe("7:00 PM next");
    expect(pdfSafe("రావు")).toEqual({ text: "????", replaced: true });
  });

  it("writes the Excel sheet: details, summary, households and a total", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      (await headcountXlsx(sample(2), now)).buffer as ArrayBuffer,
    );
    const sheet = workbook.getWorksheet("Headcount")!;
    const rows: unknown[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      rows.push((row.values as unknown[]).slice(1));
    });
    expect(rows).toEqual([
      ["Pelli (Wedding)"],
      [expect.stringContaining("Friday, 28 January 2028, 7:00")],
      ["Grand Ballroom, HITEC City, Hyderabad"],
      ["KaLi's era"],
      ["Attending: 4 people from 2 households"],
      ["Not answered yet: 2 households (up to 7 more people)"],
      ["Not attending: 1 household"],
      ["#", "Household", "Side", "People"],
      [1, "Family 1", "Groom's side", 2],
      [2, "Family 2", "Bride's side", 2],
      [undefined, "Total", undefined, 4],
      ["Made with Make My Marriage on 20 January 2028"],
    ]);
  });

  it("writes an A4 PDF that runs onto more pages for long lists", async () => {
    const short = await PDFDocument.load(await headcountPdf(sample(3), now));
    expect(short.getPageCount()).toBe(1);
    expect(short.getTitle()).toBe("Pelli (Wedding) headcount");
    const [width, height] = [
      short.getPage(0).getWidth(),
      short.getPage(0).getHeight(),
    ];
    expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
    const long = await PDFDocument.load(await headcountPdf(sample(80), now));
    expect(long.getPageCount()).toBe(3);
    // Nobody attending yet still makes a file.
    const none = await PDFDocument.load(await headcountPdf(sample(0), now));
    expect(none.getPageCount()).toBe(1);
  });
});

describe.skipIf(!TEST_DB_URI)("counting an event's guests", () => {
  let db: Awaited<ReturnType<typeof startTestDb>> | undefined;
  beforeAll(async () => {
    db = await startTestDb("headcount");
  }, 120_000);
  afterAll(async () => {
    await db?.stop();
  });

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

  const event = async (ctx: WeddingContext, name: string, day: string) =>
    (
      await createEvent(
        ctx,
        createEventSchema.parse({
          name,
          startAt: `2028-01-${day}T19:00:00+05:30`,
          endAt: `2028-01-${day}T23:00:00+05:30`,
          venue: { name: "Grand Ballroom", address: "HITEC City" },
        }),
      )
    ).id;

  async function household(
    ctx: WeddingContext,
    name: string,
    phone: string,
    allowedCount: number,
    invitedEventIds: string[],
  ) {
    const guest = await createGuest(
      ctx,
      createGuestSchema.parse({
        name,
        phone,
        side: "BRIDE",
        allowedCount,
        invitedEventIds,
      }),
    );
    return guest.inviteUrl.split("/i/")[1]!;
  }

  const answer = (
    token: string,
    eventId: string,
    status: "ATTENDING" | "NOT_ATTENDING",
    count: number,
  ) =>
    submitRsvp(
      token,
      rsvpSchema.parse({ responses: [{ eventId, status, count }] }),
    );

  it("lists attending households by name and counts the rest", async () => {
    const ctx = await wedding();
    const pelli = await event(ctx, "Pelli", "28");
    const sangeet = await event(ctx, "Sangeet", "27");
    const sharma = await household(ctx, "Sharma family", "9876500101", 4, [
      pelli,
      sangeet,
    ]);
    const rao = await household(ctx, "rao family", "9876500102", 2, [pelli]);
    const iyer = await household(ctx, "Iyer family", "9876500103", 3, [pelli]);
    await household(ctx, "Khan family", "9876500104", 5, [pelli]);
    // Only invited to Sangeet: not part of Pelli's headcount.
    const reddy = await household(ctx, "Reddy family", "9876500105", 6, [
      sangeet,
    ]);

    await answer(sharma, pelli, "ATTENDING", 3);
    await answer(sharma, sangeet, "NOT_ATTENDING", 0);
    await answer(rao, pelli, "ATTENDING", 2);
    await answer(iyer, pelli, "NOT_ATTENDING", 0);
    await answer(reddy, sangeet, "ATTENDING", 6);

    const view = await eventHeadcount(ctx, pelli);
    expect(view).toMatchObject({
      event: { id: pelli, name: "Pelli" },
      wedding: { title: "KaLi's era" },
      totals: { households: 2, people: 5 },
      notAttending: 1,
      pending: { households: 1, upTo: 5 },
    });
    // By name, whatever the capitals.
    expect(view.attending.map((h) => [h.name, h.side, h.count])).toEqual([
      ["rao family", "BRIDE", 2],
      ["Sharma family", "BRIDE", 3],
    ]);
    // Nothing private goes to the caterer.
    expect(JSON.stringify(view)).not.toMatch(/98765|inviteUrl|token/);

    expect(await eventHeadcount(ctx, sangeet)).toMatchObject({
      totals: { households: 1, people: 6 },
      notAttending: 1,
      pending: { households: 0, upTo: 0 },
    });
  });

  it("only for this wedding's events", async () => {
    const ctx = await wedding();
    const other = await wedding();
    const theirs = await event(other, "Pelli", "28");
    for (const id of [theirs, "not-an-id"]) {
      const err = await eventHeadcount(ctx, id).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
    }
  });
});
