import { randomBytes } from "node:crypto";

import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createEvent, createEventSchema } from "@/modules/events";
import {
  checkImport,
  commitImport,
  createGuest,
  createGuestSchema,
  exportGuests,
  getGuest,
  guestsPolicy,
  importCommitSchema,
  listGuests,
  listGuestsQuerySchema,
  parseExportQuery,
  previewImport,
} from "@/modules/guests";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// PRD key flow F5 step 2 ("Import shows a preview with errors and duplicate
// phone numbers before saving") and "Guest list: Excel export with filters
// applied"; API Design "Import"; decision 81.

vi.setConfig({ testTimeout: 60_000 });

const HALDI = "66d200000000000000000001";
const WEDDING = "66d200000000000000000002";
const events = [
  { id: HALDI, name: "Haldi" },
  { id: WEDDING, name: "Wedding Ceremony" },
];
const options = {
  events,
  defaultEventIds: [WEDDING],
  existing: new Map([
    [
      "+919876500001",
      { id: "66g100000000000000000001", name: "Kapoor family" },
    ],
  ]),
};
const HEADER = ["Name", "Phone", "Email", "Side", "People", "Events"];

async function failure(promise: Promise<unknown> | (() => unknown)) {
  try {
    await (typeof promise === "function" ? promise() : promise);
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error("Expected an AppError");
}

describe("checking an import's rows", () => {
  it("reads each row as valid, duplicate or error, with reasons", () => {
    const preview = checkImport(
      [
        [],
        HEADER,
        [
          "Ramesh Sharma family",
          "98765 43210",
          "Ramesh@Example.com",
          "Groom",
          "4",
          "Haldi, wedding ceremony",
        ],
        ["", "", "", "", "", ""],
        ["Kapoor family", "+91 98765 00001", "", "Bride's side", "2", ""],
        ["Bad row", "12345", "not-an-email", "Both", "0", "Mehndi"],
        ["Again", "098765-43210", "", "bride", "1", "all"],
      ],
      options,
    );
    expect(preview.counts).toEqual({ valid: 1, duplicate: 1, error: 2 });
    expect(preview.missingColumns).toEqual([]);
    const [ramesh, kapoor, bad, again] = preview.rows;
    expect(ramesh).toMatchObject({
      row: 3,
      status: "valid",
      guest: {
        name: "Ramesh Sharma family",
        phone: "+919876543210",
        email: "ramesh@example.com",
        side: "GROOM",
        allowedCount: 4,
        invitedEventIds: [HALDI, WEDDING],
      },
    });
    // No events in the file: the wedding-day events, as in the form.
    expect(kapoor).toMatchObject({
      row: 5,
      status: "duplicate",
      existing: { name: "Kapoor family" },
      guest: { side: "BRIDE", invitedEventIds: [WEDDING] },
    });
    expect(bad?.status).toBe("error");
    expect(bad?.guest).toBeNull();
    expect(Object.keys(bad?.errors ?? {}).sort()).toEqual(
      ["allowedCount", "email", "events", "phone", "side"].sort(),
    );
    expect(bad?.errors.events).toContain("“Mehndi”");
    expect(bad?.errors.events).toContain("Haldi, Wedding Ceremony");
    // The same phone twice in one file names the earlier row.
    expect(again).toMatchObject({
      status: "error",
      errors: { phone: "Same phone as row 3" },
    });
  });

  it("accepts other header spellings and says which optional columns are missing", () => {
    const preview = checkImport(
      [
        ["Household name", "Mobile Number", "SIDE", "No. of people"],
        ["Iyer family", "9123456780", "groom's family", "3"],
      ],
      { ...options, existing: new Map() },
    );
    expect(preview.counts.valid).toBe(1);
    expect(preview.missingColumns).toEqual(["Email", "Events"]);
  });

  it("refuses a file without the needed columns, rows, or with too many", async () => {
    await expect(
      failure(() => checkImport([["Name", "Phone"]], options)),
    ).resolves.toMatchObject({
      code: "VALIDATION_FAILED",
      message: expect.stringContaining("Missing: Side, People"),
    });
    await expect(
      failure(() => checkImport([[" "]], options)),
    ).resolves.toMatchObject({
      message: "The file is empty.",
    });
    await expect(
      failure(() => checkImport([HEADER], options)),
    ).resolves.toMatchObject({
      message: "The file has no households under the column names.",
    });
    const many = Array.from({ length: 3001 }, (_, i) => [
      `Family ${i}`,
      `9${String(i).padStart(9, "0")}`,
      "",
      "Bride",
      "2",
      "",
    ]);
    await expect(
      failure(() => checkImport([HEADER, ...many], options)),
    ).resolves.toMatchObject({
      message: expect.stringContaining("up to 3,000"),
    });
  });

  it("needs an event when the wedding has none on the wedding day", () => {
    const preview = checkImport(
      [HEADER, ["Iyer family", "9123456780", "", "Groom", "3", ""]],
      { ...options, defaultEventIds: [] },
    );
    expect(preview.rows[0]?.errors.events).toBe(
      "Name at least one event: Haldi, Wedding Ceremony",
    );
  });

  it("is for Admins; export is for Admins and Managers", () => {
    expect(guestsPolicy["guests.import"]).toEqual(["ADMIN"]);
    expect(guestsPolicy["guests.export"]).toEqual(["ADMIN", "MANAGER"]);
  });

  it("reads export filters without paging, and only xlsx", () => {
    const query = parseExportQuery(
      new URLSearchParams("format=xlsx&side=BRIDE&cursor=abc&limit=5"),
    );
    expect(query).toMatchObject({ success: true, data: { side: "BRIDE" } });
    expect(parseExportQuery(new URLSearchParams("format=pdf"))).toEqual({
      success: false,
      field: "format",
    });
  });

  it("commit takes at most 3,000 valid rows", () => {
    const row = {
      name: "A",
      phone: "9876543210",
      side: "BRIDE",
      allowedCount: 1,
      invitedEventIds: [HALDI],
    };
    expect(importCommitSchema.parse({ rows: [row] }).onDuplicate).toBe("SKIP");
    expect(importCommitSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(
      importCommitSchema.safeParse({ rows: [{ ...row, phone: "1" }] }).success,
    ).toBe(false);
  });
});

/** An .xlsx made the way Excel saves one. */
async function workbook(rows: ExcelJS.CellValue[][]): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Guests");
  sheet.addRows(rows);
  return new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer);
}

describe("reading files", () => {
  const ctx: WeddingContext = {
    userId: randomBytes(12).toString("hex"),
    weddingId: randomBytes(12).toString("hex"),
    role: "ADMIN",
  };
  const choices = { events, defaultEventIds: [WEDDING] };

  it("refuses other file types and files over 2 MB", async () => {
    const xls = await failure(
      previewImport(
        ctx,
        { name: "guests.xls", bytes: new Uint8Array([1, 2]) },
        choices,
      ),
    );
    expect(xls).toMatchObject({
      code: "UNSUPPORTED_FILE_TYPE",
      httpStatus: 415,
    });
    // A renamed file is refused too: an .xlsx must be a zip.
    const fake = await failure(
      previewImport(
        ctx,
        { name: "guests.xlsx", bytes: new TextEncoder().encode("Name,Phone") },
        choices,
      ),
    );
    expect(fake.code).toBe("UNSUPPORTED_FILE_TYPE");
    const big = await failure(
      previewImport(
        ctx,
        { name: "guests.csv", bytes: new Uint8Array(2 * 1024 * 1024 + 1) },
        choices,
      ),
    );
    expect(big).toMatchObject({ code: "FILE_TOO_LARGE", httpStatus: 413 });
  });

  it("refuses an .xlsx that would unpack to something huge", async () => {
    const bytes = await workbook([HEADER]);
    // Claim 100 MB for the first file in the zip's central directory.
    const view = new DataView(bytes.buffer);
    let at = bytes.length - 22;
    while (view.getUint32(at, true) !== 0x06054b50) at--;
    const directory = view.getUint32(at + 16, true);
    view.setUint32(directory + 24, 100 * 1024 * 1024, true);
    const err = await failure(
      previewImport(ctx, { name: "guests.xlsx", bytes }, choices),
    );
    expect(err).toMatchObject({
      code: "VALIDATION_FAILED",
      message: expect.stringContaining("too big"),
    });
  });

  it("refuses a CSV that isn't UTF-8", async () => {
    const err = await failure(
      previewImport(
        ctx,
        { name: "guests.csv", bytes: new Uint8Array([0x4e, 0xff, 0xfe, 0x0a]) },
        choices,
      ),
    );
    expect(err.message).toContain("UTF-8");
  });
});

describe.skipIf(!TEST_DB_URI)("importing and exporting", () => {
  let db: Awaited<ReturnType<typeof startTestDb>> | undefined;
  beforeAll(async () => {
    db = await startTestDb("guest_import");
  }, 120_000);
  afterAll(async () => {
    await db?.stop();
  });

  const context = (): WeddingContext => ({
    userId: randomBytes(12).toString("hex"),
    weddingId: randomBytes(12).toString("hex"),
    role: "ADMIN",
  });
  const event = async (ctx: WeddingContext, name: string) =>
    (
      await createEvent(
        ctx,
        createEventSchema.parse({
          name,
          startAt: "2028-01-26T10:00:00+05:30",
          endAt: "2028-01-26T14:00:00+05:30",
          venue: { name: "Hall", address: "Road" },
        }),
      )
    ).id;

  it("previews a CSV and an .xlsx the same way, phones typed as numbers included", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const choices = {
      events: [{ id: haldi, name: "Haldi" }],
      defaultEventIds: [haldi],
    };
    const existing = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Kapoor family",
        phone: "9876500001",
        side: "BRIDE",
        allowedCount: 2,
        invitedEventIds: [haldi],
      }),
    );

    const csv = new TextEncoder().encode(
      '﻿Name,Phone,Side,People\r\n"Sharma, Ramesh ""Bunty"" family",+919876543210,Groom,4\r\nKapoor family,98765 00001,Bride,3\r\n',
    );
    const fromCsv = await previewImport(
      ctx,
      { name: "Guests.CSV", bytes: csv },
      choices,
    );
    const xlsx = await workbook([
      ["Name", "Phone", "Side", "People", "Email"],
      [
        'Sharma, Ramesh "Bunty" family',
        919876543210,
        "Groom",
        4,
        {
          text: "ramesh@example.com",
          hyperlink: "mailto:ramesh@example.com",
        },
      ],
      ["Kapoor family", 9876500001, "Bride", 3, null],
    ]);
    const fromXlsx = await previewImport(
      ctx,
      { name: "guests.xlsx", bytes: xlsx },
      choices,
    );

    for (const preview of [fromCsv, fromXlsx]) {
      expect(preview.counts).toEqual({ valid: 1, duplicate: 1, error: 0 });
      expect(preview.rows[0]?.guest).toMatchObject({
        name: 'Sharma, Ramesh "Bunty" family',
        phone: "+919876543210",
        allowedCount: 4,
        invitedEventIds: [haldi],
      });
      expect(preview.rows[1]?.existing).toEqual({
        id: existing.id,
        name: "Kapoor family",
      });
    }
    expect(fromXlsx.rows[0]?.guest?.email).toBe("ramesh@example.com");
  });

  it("saves new rows, skips or updates phones on the list, and keeps answers' events", async () => {
    const ctx = context();
    const [haldi, sangeet] = [
      await event(ctx, "Haldi"),
      await event(ctx, "Sangeet"),
    ];
    const names = [
      { id: haldi, name: "Haldi" },
      { id: sangeet, name: "Sangeet" },
    ];
    const kapoor = await createGuest(
      ctx,
      createGuestSchema.parse({
        name: "Kapoor family",
        phone: "9876500001",
        email: "kapoor@example.com",
        side: "BRIDE",
        allowedCount: 2,
        invitedEventIds: [haldi],
      }),
    );
    const rows = importCommitSchema.parse({
      rows: [
        {
          name: "Sharma family",
          phone: "9876543210",
          side: "GROOM",
          allowedCount: 4,
          invitedEventIds: [haldi],
        },
        {
          name: "Kapoor parivar",
          phone: "+919876500001",
          side: "GROOM",
          allowedCount: 5,
          invitedEventIds: [sangeet],
        },
      ],
    });

    expect(await commitImport(ctx, rows, names)).toEqual({
      created: 1,
      updated: 0,
      skipped: 1,
    });
    expect((await getGuest(ctx, kapoor.id)).name).toBe("Kapoor family");

    // Again with UPDATE: Sharma is now on the list too.
    expect(
      await commitImport(ctx, { ...rows, onDuplicate: "UPDATE" }, names),
    ).toEqual({ created: 0, updated: 2, skipped: 0 });
    const updated = await getGuest(ctx, kapoor.id);
    expect(updated).toMatchObject({
      name: "Kapoor parivar",
      side: "GROOM",
      allowedCount: 5,
      email: "kapoor@example.com",
    });
    expect(updated.invitedEvents.map((e) => e.name).sort()).toEqual([
      "Haldi",
      "Sangeet",
    ]);
    const all = await listGuests(ctx, listGuestsQuerySchema.parse({}));
    expect(all.guests).toHaveLength(2);
    expect(new Set(all.guests.map((g) => g.inviteUrl)).size).toBe(2);
  });

  it("re-checks rows: deleted events and the same phone twice", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    const row = {
      name: "A",
      phone: "9876543210",
      side: "BRIDE",
      allowedCount: 1,
      invitedEventIds: [haldi],
    };
    const err = await failure(
      commitImport(
        ctx,
        importCommitSchema.parse({ rows: [row, { ...row, name: "B" }] }),
        [],
      ),
    );
    expect(err.details?.fields).toEqual({
      "rows.0.invitedEventIds": "An event in this row was deleted",
      "rows.1.invitedEventIds": "An event in this row was deleted",
      "rows.1.phone": "The same phone is in two rows",
    });
    expect(
      (await listGuests(ctx, listGuestsQuerySchema.parse({}))).guests,
    ).toEqual([]);
  });

  it("exports the filtered list with a column per event, and it imports back", async () => {
    const ctx = context();
    const haldi = await event(ctx, "Haldi");
    for (const [name, phone, side] of [
      ["Zaveri family", "9876500003", "BRIDE"],
      ["Arora family", "9876500004", "BRIDE"],
      ["Mehta family", "9876500005", "GROOM"],
    ] as const) {
      await createGuest(
        ctx,
        createGuestSchema.parse({
          name,
          phone,
          side,
          allowedCount: 3,
          invitedEventIds: [haldi],
          email: "",
        }),
      );
    }
    const file = await exportGuests(
      ctx,
      listGuestsQuerySchema.parse({ side: "BRIDE" }),
    );
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(file as unknown as ArrayBuffer);
    const sheet = book.worksheets[0]!;
    const values = (n: number) =>
      (sheet.getRow(n).values as unknown[]).slice(1);
    expect(values(1)).toEqual([
      "Name",
      "Phone",
      "Email",
      "Side",
      "People",
      "Events",
      "Invitation",
      "Notes",
      "Haldi",
    ]);
    expect(sheet.rowCount).toBe(3);
    expect(values(2)).toEqual([
      "Arora family",
      "+919876500004",
      "",
      "Bride's side",
      3,
      "Haldi",
      "Not sent",
      "",
      "Pending",
    ]);

    const back = await previewImport(
      ctx,
      { name: "guests.xlsx", bytes: file },
      { events: [{ id: haldi, name: "Haldi" }], defaultEventIds: [] },
    );
    expect(back.counts).toEqual({ valid: 0, duplicate: 2, error: 0 });
  });
});
