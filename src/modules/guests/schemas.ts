// Zod request schemas for the guests endpoints (docs/API Design v1.md,
// "Guests"; fields from the PRD's "Guest record" and Database Design's
// "guests"). Phones are stored in E.164, emails in lowercase.
import { z } from "zod";

import { parsePhone } from "@/lib/phone";

import { INVITE_STATUSES, MAX_ALLOWED_COUNT, SIDES } from "./model";

export const PHONE_MESSAGE = "Enter a phone number like 98765 43210";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Not a valid id");

const fields = {
  name: z
    .string()
    .trim()
    .min(1, "Enter the household's name, e.g. Ramesh Sharma family")
    .max(100, "Use at most 100 characters"),
  phone: z
    .string()
    .trim()
    .refine((value) => parsePhone(value) !== null, PHONE_MESSAGE)
    .transform((value) => parsePhone(value)!),
  /** "" clears it. */
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => value === "" || z.email().safeParse(value).success,
      "Enter an email like name@example.com",
    ),
  side: z.enum(SIDES, { error: "Choose the bride's or the groom's side" }),
  allowedCount: z
    .number({ error: "Enter how many people are invited" })
    .int("Use a whole number")
    .min(1, "At least 1 person")
    .max(MAX_ALLOWED_COUNT, `At most ${MAX_ALLOWED_COUNT} people`),
  invitedEventIds: z
    .array(objectId)
    .min(1, "Choose at least one event")
    .max(50)
    .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]),
  notes: z.string().trim().max(2000, "Use at most 2,000 characters"),
};

/** POST /guests (Admin, Manager). The invitation link is generated. */
export const createGuestSchema = z.object({
  name: fields.name,
  phone: fields.phone,
  email: fields.email.optional(),
  side: fields.side,
  allowedCount: fields.allowedCount,
  invitedEventIds: fields.invitedEventIds,
  notes: fields.notes.optional(),
});

/** PATCH /guests/{id}: any field, sent only when changed. */
export const updateGuestSchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: "Nothing to change",
  });

export const GUEST_SORTS = ["name", "-updatedAt"] as const;
export type GuestSort = (typeof GUEST_SORTS)[number];

export const RSVP_FILTERS = ["PENDING", "ATTENDING", "NOT_ATTENDING"] as const;

/**
 * The guest list's filters (API Design): `q` (name or phone), `side`,
 * `eventId`, `rsvp` (with `eventId`), `inviteStatus`, `noEmail=true`.
 * Also what a bulk send selects by (decision 83).
 */
export const guestFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  side: fields.side.optional(),
  eventId: objectId.optional(),
  rsvp: z.enum(RSVP_FILTERS, { error: "Choose an RSVP status" }).optional(),
  inviteStatus: z
    .enum(INVITE_STATUSES, { error: "Choose an invitation status" })
    .optional(),
  noEmail: z.literal("true").optional(),
});

/**
 * GET /guests: the filters, sorted by `name` (default) or `-updatedAt`,
 * with cursor paging, 50 by default, at most 100.
 */
export const listGuestsQuerySchema = guestFilterSchema
  .extend({
    sort: z.enum(GUEST_SORTS).default("name"),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().max(500).optional(),
  })
  .refine((query) => !query.rsvp || query.eventId, {
    message: "Choose an event to filter by RSVP",
    path: ["rsvp"],
  });

/** Reads GET /guests query parameters; empty values are ignored. */
export function parseGuestQuery(params: URLSearchParams) {
  const raw: Record<string, string> = {};
  for (const [key, value] of params) if (value !== "") raw[key] = value;
  return listGuestsQuerySchema.safeParse(raw);
}

/** POST /guests/bulk-events (API Design): add or remove many households. */
export const bulkEventsSchema = z
  .object({
    guestIds: z.array(objectId).min(1, "Choose some households").max(1500),
    add: z.array(objectId).max(50).default([]),
    remove: z.array(objectId).max(50).default([]),
  })
  .strict()
  .refine((value) => value.add.length + value.remove.length > 0, {
    message: "Choose an event to add or remove",
  })
  .refine((value) => !value.add.some((id) => value.remove.includes(id)), {
    message: "An event can't be both added and removed",
  });

/**
 * POST /guests/import/commit (API Design "Import"): the previewed rows, and
 * whether phones already on the list are skipped or updated.
 */
export const importCommitSchema = z
  .object({
    rows: z
      .array(createGuestSchema)
      .min(1, "Choose a file with households")
      .max(3000, "A file can have up to 3,000 households"),
    onDuplicate: z.enum(["SKIP", "UPDATE"]).default("SKIP"),
  })
  .strict();

/**
 * GET /guests/export (API Design): the list's filters, without paging, and
 * `format=xlsx`, the only format.
 */
export function parseExportQuery(params: URLSearchParams) {
  const raw: Record<string, string> = {};
  for (const [key, value] of params) {
    if (value === "" || key === "cursor" || key === "limit") continue;
    if (key === "format") {
      if (value !== "xlsx") return { success: false as const, field: "format" };
      continue;
    }
    raw[key] = value;
  }
  const parsed = listGuestsQuerySchema.safeParse(raw);
  return parsed.success
    ? { success: true as const, data: parsed.data }
    : {
        success: false as const,
        field: String(parsed.error.issues[0]?.path[0] ?? "query"),
      };
}

export type CreateGuestInput = z.output<typeof createGuestSchema>;
export type ImportCommitInput = z.output<typeof importCommitSchema>;
export type UpdateGuestInput = z.output<typeof updateGuestSchema>;
export type GuestQuery = z.output<typeof listGuestsQuerySchema>;
export type GuestFilter = z.output<typeof guestFilterSchema>;
export type BulkEventsInput = z.output<typeof bulkEventsSchema>;
