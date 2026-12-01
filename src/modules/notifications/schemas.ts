// Zod schemas for the notifications endpoints (docs/API Design v1.md:
// `GET /notifications?limit=20`, `POST /notifications/read` with `{ ids }`
// or `{ all: true }`).
import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Not a notification");

export const listNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: objectId.optional(),
});

export const markReadSchema = z.union(
  [
    z.object({ ids: z.array(objectId).min(1).max(100) }).strict(),
    z.object({ all: z.literal(true) }).strict(),
  ],
  { error: "Send { ids } or { all: true }" },
);

export type ListNotificationsQuery = z.output<
  typeof listNotificationsQuerySchema
>;
export type MarkReadInput = z.output<typeof markReadSchema>;
