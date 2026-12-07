// Per-event headcount for caterers and venues (PRD "Per-event headcount";
// API Design `GET /events/{id}/headcount?format=json|xlsx|pdf`; System
// Design: "aggregates RSVPs, builds the file, streams it back"; decision 88).
// Attending households by name with their counts, plus how many haven't
// answered yet, as JSON, Excel or a one-file PDF. No phone numbers or emails:
// these files go to vendors.
import "server-only";

import ExcelJS from "exceljs";
import { PDFDocument, type PDFFont, rgb, StandardFonts } from "pdf-lib";

import {
  formatDate,
  formatDayHeading,
  formatTimeRange,
  kolkataDateOf,
  todayInKolkata,
} from "@/lib/format";
import { SIDE_LABELS } from "@/lib/guest-labels";
import { getEvent } from "@/modules/events";
import { eventAttendance, type EventAttendance } from "@/modules/guests";
import { getWedding } from "@/modules/wedding";
import type { WeddingContext } from "@/platform/rbac";

import type { HeadcountFormat } from "./schemas";

export interface HeadcountView {
  event: {
    id: string;
    name: string;
    startAt: string;
    endAt: string;
    venue: { name: string; address: string };
  };
  wedding: { title: string };
  attending: EventAttendance["attending"];
  totals: { households: number; people: number };
  notAttending: number;
  pending: EventAttendance["pending"];
}

/** The event's headcount; 404 when the event isn't in this wedding. */
export async function eventHeadcount(
  ctx: WeddingContext,
  eventId: string,
): Promise<HeadcountView> {
  const event = await getEvent(ctx, eventId);
  const [wedding, attendance] = await Promise.all([
    getWedding(ctx),
    eventAttendance(ctx, event.id),
  ]);
  return {
    event: {
      id: event.id,
      name: event.name,
      startAt: event.startAt,
      endAt: event.endAt,
      venue: { name: event.venue.name, address: event.venue.address },
    },
    wedding: { title: wedding.title },
    attending: attendance.attending,
    totals: {
      households: attendance.attending.length,
      people: attendance.attending.reduce((sum, h) => sum + h.count, 0),
    },
    notAttending: attendance.notAttending,
    pending: attendance.pending,
  };
}

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** The lines above the table, the same in Excel and PDF. */
function summaryLines(view: HeadcountView): string[] {
  const { totals, pending, notAttending } = view;
  return [
    `Attending: ${plural(totals.people, "person", "people")} from ${plural(totals.households, "household", "households")}`,
    pending.households > 0
      ? `Not answered yet: ${plural(pending.households, "household", "households")} (up to ${pending.upTo.toLocaleString("en-IN")} more ${pending.upTo === 1 ? "person" : "people"})`
      : "Not answered yet: none",
    `Not attending: ${plural(notAttending, "household", "households")}`,
  ];
}

function whenLine(view: HeadcountView): string {
  return `${formatDayHeading(kolkataDateOf(view.event.startAt))}, ${formatTimeRange(view.event.startAt, view.event.endAt)}`;
}

/** "headcount-pelli-2028-01-20.xlsx": plain ASCII for every browser. */
export function headcountFileName(
  view: HeadcountView,
  format: Exclude<HeadcountFormat, "json">,
  now: Date = new Date(),
): string {
  const slug =
    view.event.name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "event";
  return `headcount-${slug}-${todayInKolkata(now)}.${format}`;
}

const generatedLine = (now: Date) =>
  `Made with Make My Marriage on ${formatDate(todayInKolkata(now), "long")}`;

/** The headcount as an Excel sheet: details, summary, then the households. */
export async function headcountXlsx(
  view: HeadcountView,
  now: Date = new Date(),
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Make My Marriage";
  const sheet = workbook.addWorksheet("Headcount");
  sheet.columns = [
    { key: "n", width: 6 },
    { key: "name", width: 40 },
    { key: "side", width: 16 },
    { key: "people", width: 10 },
  ];
  // Values are written as text or numbers, never formulas.
  sheet.addRow([view.event.name]).font = { bold: true, size: 14 };
  sheet.addRow([whenLine(view)]);
  sheet.addRow([`${view.event.venue.name}, ${view.event.venue.address}`]);
  sheet.addRow([view.wedding.title]);
  sheet.addRow([]);
  for (const line of summaryLines(view)) sheet.addRow([line]);
  sheet.addRow([]);
  const header = sheet.addRow(["#", "Household", "Side", "People"]);
  header.font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: header.number }];
  view.attending.forEach((household, index) => {
    sheet.addRow([
      index + 1,
      household.name,
      SIDE_LABELS[household.side],
      household.count,
    ]);
  });
  sheet.addRow([null, "Total", null, view.totals.people]).font = {
    bold: true,
  };
  sheet.addRow([]);
  sheet.addRow([generatedLine(now)]).font = { italic: true };
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

// The PDF's standard fonts cover Latin text (WinAnsi); anything else, such
// as a name in Telugu script, prints as "?" and the PDF says so.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/** `text` with whitespace flattened and characters the font lacks as "?". */
export function pdfSafe(text: string): { text: string; replaced: boolean } {
  let replaced = false;
  const safe = Array.from(text.replace(/\s+/g, " "), (ch) => {
    const code = ch.codePointAt(0)!;
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRA.includes(ch)
    ) {
      return ch;
    }
    replaced = true;
    return "?";
  }).join("");
  return { text: safe, replaced };
}

// docs/design-system.md colours: text, muted text, border, accent.
const TEXT = rgb(0x2d / 255, 0x24 / 255, 0x23 / 255);
const MUTED = rgb(0x77 / 255, 0x6b / 255, 0x68 / 255);
const BORDER = rgb(0xe8 / 255, 0xdf / 255, 0xd9 / 255);
const ACCENT = rgb(0x7a / 255, 0x26 / 255, 0x3a / 255);

const PAGE = { width: 595.28, height: 841.89, margin: 48 }; // A4, points
const ROW = 20;
const COLUMNS = { n: 48, name: 84, side: 400, peopleRight: 547 };

/** `text` cut with "…" to fit `width` points. */
function fit(text: string, font: PDFFont, size: number, width: number) {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let cut = text;
  while (cut && font.widthOfTextAtSize(`${cut}…`, size) > width) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

/** The headcount as an A4 PDF; the table's header repeats on every page. */
export async function headcountPdf(
  view: HeadcountView,
  now: Date = new Date(),
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${pdfSafe(view.event.name).text} headcount`);
  pdf.setCreator("Make My Marriage");
  pdf.setProducer("Make My Marriage");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let replacedAny = false;
  const safe = (text: string) => {
    const result = pdfSafe(text);
    replacedAny ||= result.replaced;
    return result.text;
  };
  const contentWidth = PAGE.width - PAGE.margin * 2;

  let page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;
  const line = (
    text: string,
    { font = regular, size = 11, color = TEXT, gap = 6 } = {},
  ) => {
    y -= size;
    page.drawText(fit(safe(text), font, size, contentWidth), {
      x: PAGE.margin,
      y,
      size,
      font,
      color,
    });
    y -= gap;
  };

  line(view.event.name, { font: bold, size: 20, color: ACCENT, gap: 10 });
  line(whenLine(view), { color: MUTED });
  line(`${view.event.venue.name}, ${view.event.venue.address}`, {
    color: MUTED,
  });
  line(view.wedding.title, { color: MUTED, gap: 18 });
  const [attendingLine, ...others] = summaryLines(view);
  line(attendingLine!, { font: bold, size: 13, gap: 8 });
  for (const text of others) line(text, { color: MUTED });
  y -= 14;

  const tableHeader = () => {
    y -= 11;
    for (const [text, x] of [
      ["#", COLUMNS.n],
      ["Household", COLUMNS.name],
      ["Side", COLUMNS.side],
    ] as const) {
      page.drawText(text, { x, y, size: 10, font: bold, color: MUTED });
    }
    page.drawText("People", {
      x: COLUMNS.peopleRight - bold.widthOfTextAtSize("People", 10),
      y,
      size: 10,
      font: bold,
      color: MUTED,
    });
    y -= 7;
    page.drawLine({
      start: { x: PAGE.margin, y },
      end: { x: PAGE.width - PAGE.margin, y },
      thickness: 1,
      color: BORDER,
    });
  };
  const row = (cells: {
    n: string;
    name: string;
    side: string;
    people: string;
    strong?: boolean;
  }) => {
    if (y - ROW < PAGE.margin + 24) {
      page = pdf.addPage([PAGE.width, PAGE.height]);
      y = PAGE.height - PAGE.margin;
      tableHeader();
    }
    const font = cells.strong ? bold : regular;
    y -= ROW - 6;
    page.drawText(cells.n, { x: COLUMNS.n, y, size: 11, font, color: MUTED });
    page.drawText(
      fit(safe(cells.name), font, 11, COLUMNS.side - COLUMNS.name - 12),
      { x: COLUMNS.name, y, size: 11, font, color: TEXT },
    );
    page.drawText(cells.side, {
      x: COLUMNS.side,
      y,
      size: 11,
      font,
      color: MUTED,
    });
    page.drawText(cells.people, {
      x: COLUMNS.peopleRight - font.widthOfTextAtSize(cells.people, 11),
      y,
      size: 11,
      font,
      color: TEXT,
    });
    y -= 6;
    page.drawLine({
      start: { x: PAGE.margin, y },
      end: { x: PAGE.width - PAGE.margin, y },
      thickness: 0.5,
      color: BORDER,
    });
  };

  tableHeader();
  if (view.attending.length === 0) {
    row({ n: "", name: "No households attending yet", side: "", people: "" });
  }
  view.attending.forEach((household, index) =>
    row({
      n: String(index + 1),
      name: household.name,
      side: SIDE_LABELS[household.side],
      people: household.count.toLocaleString("en-IN"),
    }),
  );
  row({
    n: "",
    name: "Total",
    side: "",
    people: view.totals.people.toLocaleString("en-IN"),
    strong: true,
  });

  const footer = [
    generatedLine(now),
    ...(replacedAny
      ? [
          "Some names use letters this PDF can't show (?); the Excel file has them in full.",
        ]
      : []),
  ];
  const pages = pdf.getPages();
  pages.forEach((each, index) => {
    const lines = [...footer, `Page ${index + 1} of ${pages.length}`];
    lines.forEach((text, i) => {
      each.drawText(fit(text, regular, 9, contentWidth), {
        x: PAGE.margin,
        y: PAGE.margin - 14 - i * 11,
        size: 9,
        font: regular,
        color: MUTED,
      });
    });
  });
  return pdf.save();
}
