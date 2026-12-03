// Guest import (PRD key flow F5 step 2: "Import shows a preview with errors
// and duplicate phone numbers before saving"; API Design "Import"; decision
// 81). The preview reads the file and checks every row; nothing is saved
// and the file isn't kept. Commit re-checks the rows it is sent and saves
// them. Private to the guests module: callers use index.ts.
import "server-only";

import { randomBytes } from "node:crypto";

import { recordActivity } from "@/modules/activity";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";

import { guestModels, MAX_ALLOWED_COUNT, type Side } from "./model";
import {
  type CreateGuestInput,
  createGuestSchema,
  type ImportCommitInput,
} from "./schemas";
import { MAX_IMPORT_BYTES, readSheet, sheetKindOf } from "./sheet";

/** API Design: up to 3,000 rows per file. */
export const MAX_IMPORT_ROWS = 3000;

export type ImportColumn =
  "name" | "phone" | "email" | "side" | "allowedCount" | "events" | "notes";

/**
 * Header spellings each column accepts, compared in lowercase letters and
 * digits only ("People invited" → "peopleinvited"). The export's own
 * headers are among them, so an exported list imports back.
 */
const HEADERS: Record<ImportColumn, string[]> = {
  name: ["name", "household", "householdname", "guest", "guestname", "family"],
  phone: [
    "phone",
    "phonenumber",
    "mobile",
    "mobilenumber",
    "whatsapp",
    "whatsappnumber",
    "contact",
    "contactnumber",
  ],
  email: ["email", "emailaddress", "emailid", "mail"],
  side: ["side"],
  allowedCount: [
    "allowedcount",
    "people",
    "peopleinvited",
    "count",
    "numberofpeople",
    "noofpeople",
    "numberofguests",
    "noofguests",
    "pax",
    "members",
  ],
  events: ["events", "event", "invitedto", "invitedevents"],
  notes: ["notes", "note", "remarks", "comments"],
};

const REQUIRED: ImportColumn[] = ["name", "phone", "side", "allowedCount"];
const COLUMN_LABELS: Record<ImportColumn, string> = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  side: "Side",
  allowedCount: "People",
  events: "Events",
  notes: "Notes",
};

const SIDE_WORDS: Record<string, Side> = {
  bride: "BRIDE",
  brides: "BRIDE",
  brideside: "BRIDE",
  bridesside: "BRIDE",
  bridesfamily: "BRIDE",
  groom: "GROOM",
  grooms: "GROOM",
  groomside: "GROOM",
  groomsside: "GROOM",
  groomsfamily: "GROOM",
};

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** One row of the file as the preview shows it. */
export interface ImportRow {
  /** The row number in the spreadsheet, header included. */
  row: number;
  status: "valid" | "error" | "duplicate";
  /** What the file says, for showing next to any problem. */
  values: {
    name: string;
    phone: string;
    side: string;
    allowedCount: string;
    events: string;
  };
  /** Ready to send to commit; null when the row has errors. */
  guest: CreateGuestInput | null;
  /** Field → reason, when status is "error". */
  errors: Partial<Record<ImportColumn, string>>;
  /** The household already on the list with this phone. */
  existing: { id: string; name: string } | null;
}

export interface ImportPreview {
  rows: ImportRow[];
  counts: { valid: number; duplicate: number; error: number };
  /** Optional columns the file doesn't have, e.g. ["Email", "Events"]. */
  missingColumns: string[];
}

export interface ImportCheckOptions {
  events: { id: string; name: string }[];
  /** For rows with no events: the ones on the wedding date (decision 80). */
  defaultEventIds: string[];
  /** Phones already on the list → that household. */
  existing: ReadonlyMap<string, { id: string; name: string }>;
}

const fileProblem = (message: string) =>
  new AppError("VALIDATION_FAILED", 400, message, {
    fields: { file: message },
  });

/** The first non-empty row is the header; maps each column to its index. */
function headerOf(table: string[][]): {
  at: number;
  columns: Partial<Record<ImportColumn, number>>;
} {
  const at = table.findIndex((row) => row.some((cell) => cell.trim() !== ""));
  if (at < 0) throw fileProblem("The file is empty.");
  const columns: Partial<Record<ImportColumn, number>> = {};
  (table[at] ?? []).forEach((cell, index) => {
    const key = squash(cell);
    for (const column of Object.keys(HEADERS) as ImportColumn[]) {
      if (columns[column] === undefined && HEADERS[column].includes(key)) {
        columns[column] = index;
      }
    }
  });
  const missing = REQUIRED.filter((column) => columns[column] === undefined);
  if (missing.length > 0) {
    throw fileProblem(
      `The first row needs the column names ${REQUIRED.map(
        (column) => COLUMN_LABELS[column],
      ).join(", ")}. Missing: ${missing
        .map((column) => COLUMN_LABELS[column])
        .join(", ")}.`,
    );
  }
  return { at, columns };
}

/**
 * Checks every row of a spreadsheet: required fields, phone and email
 * format, side, 1–20 people, events by name, the same phone twice in the
 * file, and phones already on the list. Pure, so it's tested directly.
 */
export function checkImport(
  table: string[][],
  options: ImportCheckOptions,
): ImportPreview {
  const { at, columns } = headerOf(table);
  const eventsByName = new Map(
    options.events.map((event) => [squash(event.name), event.id]),
  );
  const eventList = options.events.map((event) => event.name).join(", ");
  const seen = new Map<string, number>();
  const rows: ImportRow[] = [];

  for (let index = at + 1; index < table.length; index++) {
    const cells = table[index] ?? [];
    const cell = (column: ImportColumn) =>
      columns[column] === undefined ? "" : tidy(cells[columns[column]!] ?? "");
    if (!cells.some((value) => value.trim() !== "")) continue;
    if (rows.length === MAX_IMPORT_ROWS) {
      throw fileProblem(
        `A file can have up to ${MAX_IMPORT_ROWS.toLocaleString("en-IN")} households. Split it into smaller files.`,
      );
    }

    const values = {
      name: cell("name"),
      phone: cell("phone"),
      side: cell("side"),
      allowedCount: cell("allowedCount"),
      events: cell("events"),
    };
    const errors: ImportRow["errors"] = {};

    const side = SIDE_WORDS[squash(values.side)];
    if (!side) {
      errors.side = values.side
        ? `Write Bride or Groom, not “${values.side}”`
        : "Write Bride or Groom";
    }

    let allowedCount = Number.NaN;
    if (!values.allowedCount) errors.allowedCount = "Enter how many people";
    else {
      allowedCount = Number(values.allowedCount);
      if (
        !Number.isInteger(allowedCount) ||
        allowedCount < 1 ||
        allowedCount > MAX_ALLOWED_COUNT
      ) {
        errors.allowedCount = `Use a whole number from 1 to ${MAX_ALLOWED_COUNT}`;
      }
    }

    let invitedEventIds = options.defaultEventIds;
    if (values.events) {
      const names = values.events
        .split(/[,;\n]/)
        .map(tidy)
        .filter(Boolean);
      if (names.length === 1 && squash(names[0] ?? "") === "all") {
        invitedEventIds = options.events.map((event) => event.id);
      } else {
        const unknown = names.filter((name) => !eventsByName.has(squash(name)));
        if (unknown.length > 0) {
          errors.events = `No event called ${unknown
            .map((name) => `“${name}”`)
            .join(", ")}. The events are: ${eventList || "none yet"}`;
        }
        invitedEventIds = names
          .map((name) => eventsByName.get(squash(name)))
          .filter((id): id is string => id !== undefined);
      }
    }
    if (!errors.events && invitedEventIds.length === 0) {
      errors.events =
        options.events.length === 0
          ? "Add the wedding's events first"
          : `Name at least one event: ${eventList}`;
    }

    // The schema checks name, phone and email the same way the form does.
    const parsed = createGuestSchema.safeParse({
      name: values.name,
      phone: values.phone,
      email: cell("email") || undefined,
      side: side ?? "BRIDE",
      allowedCount: Number.isNaN(allowedCount) ? 1 : allowedCount,
      invitedEventIds: invitedEventIds.length
        ? invitedEventIds
        : ["0".repeat(24)],
      notes: cell("notes") || undefined,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as ImportColumn;
        if (
          field === "name" ||
          field === "phone" ||
          field === "email" ||
          field === "notes"
        ) {
          errors[field] ??= issue.message;
        }
      }
    }

    let existing: ImportRow["existing"] = null;
    if (parsed.success && !errors.phone) {
      const earlier = seen.get(parsed.data.phone);
      if (earlier !== undefined) {
        errors.phone = `Same phone as row ${earlier}`;
      } else {
        seen.set(parsed.data.phone, index + 1);
        existing = options.existing.get(parsed.data.phone) ?? null;
      }
    }

    const ok = Object.keys(errors).length === 0 && parsed.success;
    rows.push({
      row: index + 1,
      status: !ok ? "error" : existing ? "duplicate" : "valid",
      values,
      guest: ok ? { ...parsed.data, side: side!, invitedEventIds } : null,
      errors,
      existing: ok ? existing : null,
    });
  }

  if (rows.length === 0) {
    throw fileProblem("The file has no households under the column names.");
  }
  const counts = { valid: 0, duplicate: 0, error: 0 };
  for (const row of rows) counts[row.status]++;
  const missingColumns = (["email", "events"] as const)
    .filter((column) => columns[column] === undefined)
    .map((column) => COLUMN_LABELS[column]);
  return { rows, counts, missingColumns };
}

async function models() {
  return guestModels(await connectDb());
}

/**
 * POST /guests/import/preview (Admin): reads an .xlsx or .csv up to 2 MB
 * and returns each row as valid, error (with reasons) or duplicate (with
 * the household already on the list). Nothing is saved.
 */
export async function previewImport(
  ctx: WeddingContext,
  file: { name: string; bytes: Uint8Array },
  choices: {
    events: { id: string; name: string }[];
    defaultEventIds: string[];
  },
): Promise<ImportPreview> {
  if (file.bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new AppError("FILE_TOO_LARGE", 413, "Choose a file of up to 2 MB.");
  }
  const kind = sheetKindOf(file.name, file.bytes);
  const table = await readSheet(kind, file.bytes);

  const { Guest } = await models();
  const onList = await Guest.find(
    { weddingId: ctx.weddingId },
    { phone: 1, name: 1 },
  ).limit(MAX_IMPORT_ROWS * 2);
  return checkImport(table, {
    ...choices,
    existing: new Map(
      onList.map((guest) => [
        guest.phone,
        { id: guest._id.toString(), name: guest.name },
      ]),
    ),
  });
}

const rowsProblem = (fields: Record<string, string>) =>
  new AppError(
    "VALIDATION_FAILED",
    400,
    "Some rows changed since the preview. Check the file again.",
    { fields },
  );

const households = (n: number) =>
  `${n} ${n === 1 ? "household" : "households"}`;

/**
 * POST /guests/import/commit (Admin): saves the previewed rows. Every row
 * is checked again; a phone already on the list is skipped or updated, as
 * chosen. Updating replaces the name, side and people, sets email and notes
 * when the file has them, and adds the file's events (keeping the
 * household's other events and answers; decision 81).
 */
export async function commitImport(
  ctx: WeddingContext,
  input: ImportCommitInput,
  events: { id: string; name: string }[],
): Promise<{ created: number; updated: number; skipped: number }> {
  const eventIds = new Set(events.map((event) => event.id));
  const problems: Record<string, string> = {};
  const firstRow = new Map<string, number>();
  input.rows.forEach((row, index) => {
    if (row.invitedEventIds.some((id) => !eventIds.has(id))) {
      problems[`rows.${index}.invitedEventIds`] =
        "An event in this row was deleted";
    }
    if (firstRow.has(row.phone)) {
      problems[`rows.${index}.phone`] = "The same phone is in two rows";
    } else firstRow.set(row.phone, index);
  });

  const { Guest } = await models();
  const existing = new Map(
    (
      await Guest.find({
        weddingId: ctx.weddingId,
        phone: { $in: [...firstRow.keys()] },
      })
    ).map((guest) => [guest.phone, guest]),
  );

  const creates: CreateGuestInput[] = [];
  const updates: Parameters<typeof Guest.bulkWrite>[0] = [];
  let skipped = 0;
  input.rows.forEach((row, index) => {
    const current = existing.get(row.phone);
    if (!current) {
      creates.push(row);
      return;
    }
    if (input.onDuplicate === "SKIP") {
      skipped++;
      return;
    }
    const invited = [
      ...new Set([
        ...current.invitedEventIds.map(String),
        ...row.invitedEventIds,
      ]),
    ];
    const confirmed = current.rsvp.find((r) => r.count > row.allowedCount);
    if (confirmed) {
      problems[`rows.${index}.allowedCount`] =
        `${confirmed.count} people already said they're coming`;
    }
    updates.push({
      updateOne: {
        filter: { _id: current._id, weddingId: ctx.weddingId },
        update: {
          $set: {
            name: row.name,
            side: row.side,
            allowedCount: row.allowedCount,
            invitedEventIds: invited,
            ...(row.email && { email: row.email }),
            ...(row.notes && { notes: row.notes }),
            updatedBy: ctx.userId,
          },
        },
      },
    });
  });
  if (Object.keys(problems).length > 0) throw rowsProblem(problems);

  let created = 0;
  if (creates.length > 0) {
    const docs = creates.map((row) => ({
      weddingId: ctx.weddingId,
      name: row.name,
      phone: row.phone,
      ...(row.email && { email: row.email }),
      side: row.side,
      allowedCount: row.allowedCount,
      invitedEventIds: row.invitedEventIds,
      ...(row.notes && { notes: row.notes }),
      token: randomBytes(32).toString("base64url"),
      createdBy: ctx.userId,
      updatedBy: ctx.userId,
    }));
    try {
      created = (await Guest.insertMany(docs, { ordered: false })).length;
    } catch (err) {
      // Someone added one of these phones since the check: that row is
      // skipped, the others are saved.
      const failed = err as {
        insertedDocs?: unknown[];
        writeErrors?: { code?: number; err?: { code?: number } }[];
      };
      const errors = failed.writeErrors ?? [];
      if (
        !failed.insertedDocs ||
        errors.length === 0 ||
        errors.some((e) => (e.code ?? e.err?.code) !== 11000)
      ) {
        throw err;
      }
      created = failed.insertedDocs.length;
      skipped += errors.length;
    }
  }
  if (updates.length > 0) await Guest.bulkWrite(updates, { ordered: false });

  if (created + updates.length > 0) {
    const parts = [
      `${households(created)} added`,
      updates.length > 0 && `${updates.length} updated`,
      skipped > 0 && `${skipped} skipped`,
    ].filter(Boolean);
    await recordActivity(ctx, {
      action: "CREATE",
      // The whole guest list: the activity page links this to /guests.
      entity: { type: "GUEST", id: ctx.weddingId, label: "Guest list" },
      did: `imported a guest spreadsheet: ${parts.join(", ")}`,
    });
  }
  return { created, updated: updates.length, skipped };
}
