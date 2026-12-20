// Zod request schemas for the gallery endpoints (docs/API Design v1.md,
// "Gallery and upload endpoints").
import { z } from "zod";

import { ALBUMS } from "./model";

/** System Design: batches of up to 20 photos per call. */
export const MAX_BATCH = 20;
/** System Design: a 10 MB limit per file. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** A 400 px thumbnail is about 40 KB; 1 MB leaves plenty of room. */
export const MAX_THUMB_BYTES = 1024 * 1024;
/** JPEG, PNG and WebP; HEIC is converted in the browser (System Design). */
export const PHOTO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
export type PhotoType = keyof typeof PHOTO_TYPES;

const objectId = z
  .string()
  .regex(/^[0-9a-f]{24}$/i, "Not a valid id")
  .transform((id) => id.toLowerCase());

const pixels = z.number().int().min(1).max(20_000);

// Size and type limits are checked in the service, so they can answer 413
// and 415 as API Design says rather than 400.
export const reserveUploadsSchema = z.object({
  eventId: objectId,
  album: z.enum(ALBUMS),
  files: z
    .array(
      z.object({
        clientId: z.string().trim().min(1).max(64),
        contentType: z.string().trim().toLowerCase().max(100),
        bytes: z.number().int().min(1),
        thumbBytes: z.number().int().min(1),
        width: pixels,
        height: pixels,
      }),
    )
    .min(1, "Choose at least one photo")
    .max(MAX_BATCH, `Up to ${MAX_BATCH} photos at a time`),
});
export type ReserveUploadsInput = z.infer<typeof reserveUploadsSchema>;

// Uploads from an event QR code: no album (always GUEST) and no event (the
// token names it), as API Design "Uploads by guests and QR" says.
export const reserveQrUploadsSchema = reserveUploadsSchema.pick({
  files: true,
});
export type ReserveQrUploadsInput = z.infer<typeof reserveQrUploadsSchema>;

export const completeUploadsSchema = z.object({
  photoIds: z
    .array(objectId)
    .min(1)
    .max(MAX_BATCH, `Up to ${MAX_BATCH} photos at a time`),
});
export type CompleteUploadsInput = z.infer<typeof completeUploadsSchema>;

/** API Design: 60 photos a page by default. */
export const PHOTO_PAGE_SIZE = 60;

// `GET /photos`: `eventId` (or `unsorted`), `album`, `uploaderId`, newest
// first, cursor paging.
export const listPhotosQuerySchema = z.object({
  eventId: z.union([z.literal("unsorted"), objectId]).optional(),
  album: z.enum(ALBUMS).optional(),
  uploaderId: objectId.optional(),
  cursor: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(PHOTO_PAGE_SIZE).optional(),
});
export type ListPhotosQuery = z.infer<typeof listPhotosQuerySchema>;
