// Reading and writing guest spreadsheets (PRD "Excel/CSV import", "Guest
// list: Excel export"; API Design "Import"; System Design names ExcelJS).
// Reading gives plain text cells, so a phone typed as a number or an email
// saved as a link reads the same as typed text. Private to the guests
// module.
import "server-only";

import ExcelJS from "exceljs";

import { AppError } from "@/platform/errors";

/** API Design: at most 2 MB per file. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/**
 * An .xlsx is a zip; a small one can unpack to something huge. The zip's
 * own list of contents is checked first, and anything that would unpack
 * past this is refused (decision 81).
 */
const MAX_UNZIPPED_BYTES = 40 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 2000;

export type SheetKind = "xlsx" | "csv";

const unsupported = () =>
  new AppError(
    "UNSUPPORTED_FILE_TYPE",
    415,
    "Choose an Excel (.xlsx) or CSV file. Older .xls files can be saved as .xlsx from Excel.",
  );

const unreadable = (message: string) =>
  new AppError("VALIDATION_FAILED", 400, message, {
    fields: { file: message },
  });

/** Which reader a file needs, from its name and first bytes. */
export function sheetKindOf(name: string, bytes: Uint8Array): SheetKind {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  const isZip =
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
  if (extension === "xlsx" && isZip) return "xlsx";
  if (extension === "csv" && !isZip) return "csv";
  throw unsupported();
}

/** Total unpacked size from the zip's central directory, or null if unreadable. */
export function unzippedSize(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record sits in the last 22 + 65,535 bytes.
  let end = -1;
  for (
    let i = bytes.length - 22;
    i >= Math.max(0, bytes.length - 65_557);
    i--
  ) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const entries = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (entries > MAX_ZIP_ENTRIES || at === 0xffffffff) return null;
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) {
      return null;
    }
    const size = view.getUint32(at + 24, true);
    if (size === 0xffffffff) return null; // zip64: never needed for 2 MB
    total += size;
    at +=
      46 +
      view.getUint16(at + 28, true) +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return total;
}

/**
 * CSV as Excel and Google Sheets save it (RFC 4180): commas, quoted fields
 * with "" for a quote, CRLF or LF. A UTF-8 byte-order mark is dropped.
 * Values stay text, so "+91…" and "098…" keep their digits.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** A cell as the text a person sees, whatever ExcelJS stored. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") {
    // 9876543210 typed as a number, not 9.87654321e9.
    return Number.isInteger(value) ? value.toFixed(0) : String(value);
  }
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ("richText" in value)
    return value.richText.map((part) => part.text).join("");
  if ("hyperlink" in value) {
    const text = value.text as ExcelJS.CellValue;
    return typeof text === "string" ? text : cellText(text);
  }
  if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
  if ("error" in value) return "";
  return "";
}

/** The first sheet of an .xlsx, as rows of text cells. */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const size = unzippedSize(bytes);
  if (size === null) {
    throw unreadable(
      "This file couldn't be read. Save it again from Excel and retry.",
    );
  }
  if (size > MAX_UNZIPPED_BYTES) {
    throw unreadable(
      "This file is too big to read. Keep it to the guest list only.",
    );
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw unreadable(
      "This file couldn't be read. Save it again from Excel and retry.",
    );
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row, number) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      cells[column - 1] = cellText(cell.value);
    });
    rows[number - 1] = Array.from(cells, (cell) => cell ?? "");
  });
  return Array.from(rows, (row) => row ?? []);
}

/** A file's rows of text cells, read by its kind. */
export async function readSheet(
  kind: SheetKind,
  bytes: Uint8Array,
): Promise<string[][]> {
  if (kind === "xlsx") return readXlsx(bytes);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw unreadable("Save the CSV as UTF-8 (Excel: CSV UTF-8) and retry.");
  }
  return parseCsv(text);
}

export interface SheetColumn {
  header: string;
  width: number;
}

/** An .xlsx with one sheet: a bold, frozen header row, then the rows. */
export async function writeXlsx(
  sheetName: string,
  columns: SheetColumn[],
  rows: (string | number)[][],
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Make My Marriage";
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = columns.map((column) => ({
    header: column.header,
    width: column.width,
  }));
  sheet.getRow(1).font = { bold: true };
  // Values are written as text or numbers, never formulas.
  sheet.addRows(rows);
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
