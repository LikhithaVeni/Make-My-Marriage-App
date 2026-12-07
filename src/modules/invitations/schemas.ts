// Zod request schemas for the invitations endpoints (API Design
// "Invitations").
import { z } from "zod";

import { guestFilterSchema } from "@/modules/guests";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Not a valid id");

export const MESSAGE_KINDS = ["INVITE", "REMINDER"] as const;

export const HEADCOUNT_FORMATS = ["json", "xlsx", "pdf"] as const;
export type HeadcountFormat = (typeof HEADCOUNT_FORMATS)[number];

/** GET /events/{id}/headcount?format=json|xlsx|pdf (JSON when left out). */
export const headcountQuerySchema = z.object({
  format: z.enum(HEADCOUNT_FORMATS).default("json"),
});

/** POST /guests/{id}/whatsapp: the invitation (default) or a reminder. */
export const whatsappSchema = z
  .object({ type: z.enum(MESSAGE_KINDS).default("INVITE") })
  .strict();

/**
 * POST /invitations/bulk (Admin): invitations or reminders by email to the
 * chosen households, or to everyone matching the list's filters (API
 * Design; PRD "Send to all selected / all not-yet-invited").
 */
export const bulkSendSchema = z
  .object({
    type: z.enum(MESSAGE_KINDS, { error: "Choose invitations or reminders" }),
    guestIds: z.array(objectId).min(1).max(3000).optional(),
    filter: guestFilterSchema.strict().optional(),
  })
  .strict()
  .refine((value) => (value.guestIds ? 1 : 0) + (value.filter ? 1 : 0) === 1, {
    message: "Send to chosen households or to a filter, not both",
    path: ["guestIds"],
  })
  .refine((value) => !value.filter?.rsvp || value.filter.eventId, {
    message: "Choose an event to filter by RSVP",
    path: ["filter"],
  });

/**
 * PUT /public/i/{token}/rsvp (API Design "RSVP"): answers for one or more
 * of the household's events. Attending needs at least 1 person; Not
 * attending counts 0. Each event once.
 */
export const rsvpSchema = z
  .object({
    responses: z
      .array(
        z
          .object({
            eventId: objectId,
            status: z.enum(["ATTENDING", "NOT_ATTENDING"], {
              error: "Choose Attending or Not attending",
            }),
            count: z
              .number({ error: "Say how many are coming" })
              .int("Use a whole number")
              .min(0)
              .max(20),
          })
          .strict()
          .refine((r) => r.status === "NOT_ATTENDING" || r.count >= 1, {
            message: "Say how many are coming",
            path: ["count"],
          }),
      )
      .min(1, "Answer for at least one event")
      .max(50),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.responses.map((r) => r.eventId.toLowerCase())).size ===
      value.responses.length,
    { message: "Answer each event once", path: ["responses"] },
  );

export type RsvpInput = z.output<typeof rsvpSchema>;
export type WhatsappInput = z.output<typeof whatsappSchema>;
export type BulkSendInput = z.output<typeof bulkSendSchema>;
