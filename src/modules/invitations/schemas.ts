// Zod request schemas for the invitations endpoints (API Design
// "Invitations").
import { z } from "zod";

import { guestFilterSchema } from "@/modules/guests";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Not a valid id");

export const MESSAGE_KINDS = ["INVITE", "REMINDER"] as const;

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

export type WhatsappInput = z.output<typeof whatsappSchema>;
export type BulkSendInput = z.output<typeof bulkSendSchema>;
