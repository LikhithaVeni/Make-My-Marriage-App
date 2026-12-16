// Gallery business logic, part 1: storage and uploads (System Design "File
// uploads, gallery and exports"; API Design "Gallery and upload endpoints";
// decision 92). Organisers reserve up to 20 uploads at a time and get signed
// PUT links, the browser sends the files straight to R2, then confirms them.
// Deleting hides a photo at once and a job removes its files. Callers outside
// this module reach it only through index.ts.
import "server-only";

import { type ClientSession, Types } from "mongoose";

import { quoted, recordActivity } from "@/modules/activity";
import { findUsersByIds } from "@/modules/auth";
import { eventNamesOf, type EventLinks } from "@/modules/events";
import { addStorageBytes } from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { enqueueJob, type JobDoc, type JobHandlers } from "@/platform/jobs";
import type { WeddingContext } from "@/platform/rbac";
import { getStorage, type Storage } from "@/platform/storage";

import {
  type Album,
  type PhotoDoc,
  photoModels,
  type UploaderKind,
} from "./model";
import { galleryPolicy } from "./policy";
import {
  type CompleteUploadsInput,
  type ListPhotosQuery,
  MAX_PHOTO_BYTES,
  MAX_THUMB_BYTES,
  PHOTO_PAGE_SIZE,
  PHOTO_TYPES,
  type PhotoType,
  type ReserveUploadsInput,
} from "./schemas";

/** System Design: upload links are valid for 10 minutes. */
export const UPLOAD_LINK_SECONDS = 10 * 60;
/** API Design: a full-size download link lasts 1 hour. */
export const DOWNLOAD_LINK_SECONDS = 60 * 60;
/** System Design: PENDING uploads older than 1 hour are cleaned up. */
export const PENDING_MAX_AGE_MS = 60 * 60_000;

const HOUR_MS = 60 * 60_000;

async function models() {
  return photoModels(await connectDb());
}

interface Options {
  storage?: Storage;
  now?: Date;
}

const forbidden = (message: string) => new AppError("FORBIDDEN", 403, message);
const notFound = () =>
  new AppError("NOT_FOUND", 404, "This photo doesn't exist.");

function canUpload(ctx: WeddingContext, album: Album): boolean {
  const action = album === "PRO" ? "gallery.uploadPro" : "gallery.uploadGuest";
  return (galleryPolicy[action] as readonly string[]).includes(ctx.role);
}

/** `weddings/{w}/photos/{event}/{guest|pro}/{photoId}` (System Design). */
function keysOf(
  weddingId: string,
  eventId: string,
  album: Album,
  photoId: string,
  type: PhotoType,
): { key: string; thumbKey: string } {
  const folder = `weddings/${weddingId}/photos/${eventId}/${album === "PRO" ? "pro" : "guest"}`;
  return {
    key: `${folder}/${photoId}.${PHOTO_TYPES[type]}`,
    thumbKey: `${folder}/${photoId}_thumb.jpg`,
  };
}

export interface ReservedUpload {
  clientId: string;
  photoId: string;
  putUrl: string;
  thumbPutUrl: string;
  /** Send these with the full-size PUT; the thumbnail is always JPEG. */
  headers: { "Content-Type": string };
  thumbHeaders: { "Content-Type": "image/jpeg" };
  expiresAt: string;
}

/**
 * `POST /photos/uploads`: checks the album, event, types and sizes, records
 * each photo as PENDING and returns signed PUT links for the file and its
 * thumbnail, valid 10 minutes. Queues a cleanup for whatever is never
 * confirmed.
 */
export async function reservePhotoUploads(
  ctx: WeddingContext,
  input: ReserveUploadsInput,
  { storage = getStorage(), now = new Date() }: Options = {},
): Promise<{ uploads: ReservedUpload[] }> {
  if (!canUpload(ctx, input.album)) {
    throw forbidden(
      input.album === "PRO"
        ? "Only Admins and the photographer can upload to the professional album."
        : "Only Admins and Managers can upload to the guest album here.",
    );
  }
  for (const file of input.files) {
    if (!(file.contentType in PHOTO_TYPES)) {
      throw new AppError(
        "UNSUPPORTED_FILE_TYPE",
        415,
        "Photos must be JPEG, PNG or WebP.",
        { clientId: file.clientId },
      );
    }
    if (file.bytes > MAX_PHOTO_BYTES || file.thumbBytes > MAX_THUMB_BYTES) {
      throw new AppError(
        "FILE_TOO_LARGE",
        413,
        "Each photo must be 10 MB or smaller.",
        { clientId: file.clientId },
      );
    }
  }
  const events = await eventNamesOf(ctx);
  if (!events.some((event) => event.id === input.eventId)) {
    throw new AppError("VALIDATION_FAILED", 400, "Choose an event.", {
      fields: { eventId: "Choose one of this wedding's events" },
    });
  }
  const [user] = await findUsersByIds([ctx.userId]);

  const { Photo } = await models();
  const docs = input.files.map((file) => {
    const photo = new Photo({
      weddingId: ctx.weddingId,
      eventId: input.eventId,
      album: input.album,
      uploader: { kind: "USER", id: ctx.userId, name: user?.name ?? "Someone" },
      key: "-",
      thumbKey: "-",
      bytes: file.bytes + file.thumbBytes,
      width: file.width,
      height: file.height,
      status: "PENDING",
    });
    Object.assign(
      photo,
      keysOf(
        ctx.weddingId,
        input.eventId,
        input.album,
        photo._id.toString(),
        file.contentType as PhotoType,
      ),
    );
    return photo;
  });
  await Photo.insertMany(docs);

  // One cleanup per wedding per hour of reservations, an hour after that
  // hour ends: by then every one of them is over an hour old.
  const hourStart = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  await enqueueJob(
    {
      type: "UPLOAD_CLEANUP",
      weddingId: ctx.weddingId,
      payload: { weddingId: ctx.weddingId },
      idempotencyKey: `UPLOAD_CLEANUP:${ctx.weddingId}:${hourStart}`,
      runAfter: new Date(hourStart + HOUR_MS + PENDING_MAX_AGE_MS + 60_000),
    },
    { now },
  );

  const expiresAt = new Date(
    now.getTime() + UPLOAD_LINK_SECONDS * 1000,
  ).toISOString();
  const uploads = await Promise.all(
    docs.map(async (photo, i) => {
      const file = input.files[i]!;
      const [putUrl, thumbPutUrl] = await Promise.all([
        storage.signPut(photo.key, file.contentType, UPLOAD_LINK_SECONDS),
        storage.signPut(photo.thumbKey, "image/jpeg", UPLOAD_LINK_SECONDS),
      ]);
      return {
        clientId: file.clientId,
        photoId: photo._id.toString(),
        putUrl,
        thumbPutUrl,
        headers: { "Content-Type": file.contentType },
        thumbHeaders: { "Content-Type": "image/jpeg" as const },
        expiresAt,
      };
    }),
  );
  return { uploads };
}

export interface CompleteResult {
  /** Confirmed now or earlier. */
  ready: string[];
  /** A file isn't in storage yet: upload again, then confirm again. */
  missing: string[];
  /** Stored files bigger than allowed: removed, not added. */
  rejected: string[];
}

/**
 * `POST /photos/complete`: checks each reserved photo's two files are in
 * storage (HEAD), marks it READY, adds its bytes to the wedding and writes
 * one activity entry per call. Confirming again is harmless. Only the person
 * who reserved a photo confirms it; anything else, or a reservation already
 * cleaned up, is 404, and the browser starts that photo over.
 */
export async function completePhotoUploads(
  ctx: WeddingContext,
  input: CompleteUploadsInput,
  { storage = getStorage(), now = new Date() }: Options = {},
): Promise<CompleteResult> {
  const ids = [...new Set(input.photoIds)];
  const { Photo } = await models();
  const photos = await Photo.find({
    _id: { $in: ids },
    weddingId: ctx.weddingId,
    "uploader.kind": "USER",
    "uploader.id": ctx.userId,
    status: { $in: ["PENDING", "READY"] },
  });
  if (photos.length !== ids.length) {
    throw new AppError(
      "NOT_FOUND",
      404,
      "Some uploads have expired. Choose those photos again.",
      {
        photoIds: ids.filter(
          (id) => !photos.some((photo) => photo._id.toString() === id),
        ),
      },
    );
  }

  const result: CompleteResult = { ready: [], missing: [], rejected: [] };
  const confirmed: PhotoDoc[] = [];
  let addedBytes = 0;
  await Promise.all(
    photos.map(async (photo) => {
      const id = photo._id.toString();
      if (photo.status === "READY") {
        result.ready.push(id);
        return;
      }
      const [full, thumb] = await Promise.all([
        storage.sizeOf(photo.key),
        storage.sizeOf(photo.thumbKey),
      ]);
      if (full === null || thumb === null) {
        result.missing.push(id);
        return;
      }
      if (full > MAX_PHOTO_BYTES || thumb > MAX_THUMB_BYTES) {
        // A signed PUT can't limit the size, so it's checked here.
        await Promise.all([
          storage.remove(photo.key),
          storage.remove(photo.thumbKey),
        ]);
        await Photo.deleteOne({ _id: photo._id, status: "PENDING" });
        result.rejected.push(id);
        return;
      }
      // Only the call that moves it from PENDING counts its bytes, so two
      // confirmations at once add them once.
      const { modifiedCount } = await Photo.updateOne(
        { _id: photo._id, status: "PENDING" },
        { $set: { status: "READY", readyAt: now, bytes: full + thumb } },
      );
      result.ready.push(id);
      if (modifiedCount === 1) {
        addedBytes += full + thumb;
        confirmed.push(photo);
      }
    }),
  );

  if (confirmed.length > 0) {
    await addStorageBytes(ctx.weddingId, addedBytes);
    const first = confirmed[0]!;
    const eventName = (await eventNamesOf(ctx)).find(
      (event) => event.id === first.eventId?.toString(),
    )?.name;
    const what =
      confirmed.length === 1 ? "a photo" : `${confirmed.length} photos`;
    const album =
      first.album === "PRO" ? "the professional album" : "the guest album";
    await recordActivity(ctx, {
      action: "UPLOAD",
      entity: {
        type: "PHOTO",
        id: first._id.toString(),
        label: eventName ?? "Unsorted",
      },
      did: `uploaded ${what} to ${album}${eventName ? ` of ${quoted(eventName)}` : ""}`,
    });
  }
  // Keep the caller's order.
  const order = (list: string[]) => ids.filter((id) => list.includes(id));
  return {
    ready: order(result.ready),
    missing: order(result.missing),
    rejected: order(result.rejected),
  };
}

async function findVisible(ctx: WeddingContext, id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id)) throw notFound();
  const { Photo } = await models();
  const photo = await Photo.findOne({
    _id: id,
    weddingId: ctx.weddingId,
    status: "READY",
  });
  if (!photo) throw notFound();
  return photo;
}

/**
 * `GET /photos/{id}/download`: a signed link to the full-size file, valid
 * 1 hour, that downloads it as `photo-<id>.<ext>`.
 */
export async function photoDownloadUrl(
  ctx: WeddingContext,
  id: string,
  { storage = getStorage(), now = new Date() }: Options = {},
): Promise<{ url: string; expiresAt: string }> {
  const photo = await findVisible(ctx, id);
  const ext = photo.key.slice(photo.key.lastIndexOf(".") + 1);
  return {
    url: await storage.signGet(
      photo.key,
      DOWNLOAD_LINK_SECONDS,
      `photo-${photo._id.toString()}.${ext}`,
    ),
    expiresAt: new Date(
      now.getTime() + DOWNLOAD_LINK_SECONDS * 1000,
    ).toISOString(),
  };
}

/**
 * `DELETE /photos/{id}`: hides the photo at once (status DELETED), records
 * who did it and queues a job that removes its files (Database Design "What
 * happens on delete"). Admins delete any photo, Photographers only their own
 * professional ones.
 */
export async function deletePhoto(
  ctx: WeddingContext,
  id: string,
  { now = new Date() }: Pick<Options, "now"> = {},
): Promise<void> {
  const photo = await findVisible(ctx, id);
  if (
    ctx.role !== "ADMIN" &&
    !(
      ctx.role === "PHOTOGRAPHER" &&
      photo.album === "PRO" &&
      photo.uploader.id?.toString() === ctx.userId
    )
  ) {
    throw forbidden("You can delete only your own professional photos.");
  }
  const { Photo } = await models();
  const { modifiedCount } = await Photo.updateOne(
    { _id: photo._id, status: "READY" },
    {
      $set: {
        status: "DELETED",
        deletedAt: now,
        deletedBy: { kind: "USER", id: ctx.userId },
      },
    },
  );
  if (modifiedCount === 0) throw notFound();
  await enqueueJob(
    {
      type: "PHOTO_PURGE",
      weddingId: ctx.weddingId,
      payload: { photoId: photo._id.toString() },
      idempotencyKey: `PHOTO_PURGE:${photo._id.toString()}`,
    },
    { now },
  );
  const eventName = (await eventNamesOf(ctx)).find(
    (event) => event.id === photo.eventId?.toString(),
  )?.name;
  await recordActivity(ctx, {
    action: "DELETE",
    entity: {
      type: "PHOTO",
      id: photo._id.toString(),
      label: eventName ?? "Unsorted",
    },
    did: `deleted a photo${eventName ? ` from ${quoted(eventName)}` : ""}`,
  });
}

// ---------------------------------------------------------------- viewing

/** System Design: thumbnails are signed for 1 hour. */
export const THUMB_LINK_SECONDS = 60 * 60;

/** A photo in a gallery list (API Design "List item shape"). */
export interface PhotoView {
  id: string;
  /** Null in the Unsorted album. */
  eventId: string | null;
  album: Album;
  uploader: { kind: UploaderKind; name: string };
  thumbUrl: string;
  width: number;
  height: number;
  createdAt: string;
  /** Whether the viewer may delete it. */
  canDelete: boolean;
}

export interface PhotoPage {
  photos: PhotoView[];
  nextCursor: string | null;
  limit: number;
}

function mayDelete(ctx: WeddingContext, photo: PhotoDoc): boolean {
  return (
    ctx.role === "ADMIN" ||
    (ctx.role === "PHOTOGRAPHER" &&
      photo.album === "PRO" &&
      photo.uploader.id?.toString() === ctx.userId)
  );
}

/**
 * `GET /photos`: ready photos, newest first, 60 a page, each with a
 * thumbnail link signed for an hour. Photographers see professional albums
 * only.
 */
export async function listPhotos(
  ctx: WeddingContext,
  query: ListPhotosQuery,
  { storage = getStorage() }: Pick<Options, "storage"> = {},
): Promise<PhotoPage> {
  if (ctx.role === "PHOTOGRAPHER" && query.album !== "PRO") {
    throw forbidden("Photographers see the professional albums only.");
  }
  const limit = query.limit ?? PHOTO_PAGE_SIZE;
  const filter: Record<string, unknown> = {
    weddingId: ctx.weddingId,
    status: "READY",
  };
  if (query.eventId === "unsorted") filter.eventId = { $exists: false };
  else if (query.eventId) filter.eventId = query.eventId;
  if (query.album) filter.album = query.album;
  if (query.uploaderId) filter["uploader.id"] = query.uploaderId;
  if (query.cursor) filter._id = { $lt: query.cursor };

  const { Photo } = await models();
  const docs = await Photo.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1);
  const page = docs.slice(0, limit);
  const photos = await Promise.all(
    page.map(async (photo) => ({
      id: photo._id.toString(),
      eventId: photo.eventId?.toString() ?? null,
      album: photo.album,
      uploader: { kind: photo.uploader.kind, name: photo.uploader.name },
      thumbUrl: await storage.signGet(photo.thumbKey, THUMB_LINK_SECONDS),
      width: photo.width,
      height: photo.height,
      createdAt: photo.createdAt.toISOString(),
      canDelete: mayDelete(ctx, photo),
    })),
  );
  return {
    photos,
    nextCursor:
      docs.length > limit ? page[page.length - 1]!._id.toString() : null,
    limit,
  };
}

/** One event's albums, or Unsorted (`eventId` null). */
export interface AlbumSummary {
  eventId: string | null;
  name: string;
  guestCount: number;
  proCount: number;
  /** The newest photo's thumbnail, signed for an hour. */
  coverUrl: string | null;
}

/**
 * `GET /photos/albums`: per event, in schedule order, its guest and
 * professional photo counts and a cover; then Unsorted when it has photos.
 */
export async function photoAlbums(
  ctx: WeddingContext,
  { storage = getStorage() }: Pick<Options, "storage"> = {},
): Promise<AlbumSummary[]> {
  const { Photo } = await models();
  const groups = await Photo.aggregate<{
    _id: { eventId: Types.ObjectId | null; album: Album };
    count: number;
    newestId: Types.ObjectId;
    newestThumb: string;
  }>([
    {
      $match: {
        weddingId: new Types.ObjectId(ctx.weddingId),
        status: "READY",
      },
    },
    { $sort: { _id: -1 } },
    {
      $group: {
        _id: { eventId: { $ifNull: ["$eventId", null] }, album: "$album" },
        count: { $sum: 1 },
        newestId: { $first: "$_id" },
        newestThumb: { $first: "$thumbKey" },
      },
    },
  ]);
  const albumOf = (eventId: string | null) => {
    const mine = groups.filter(
      (group) => (group._id.eventId?.toString() ?? null) === eventId,
    );
    const count = (album: Album) =>
      mine.find((group) => group._id.album === album)?.count ?? 0;
    const newest = mine.sort((a, b) =>
      b.newestId.toString().localeCompare(a.newestId.toString()),
    )[0];
    return { guestCount: count("GUEST"), proCount: count("PRO"), newest };
  };

  const rows = (await eventNamesOf(ctx)).map((event) => ({
    eventId: event.id as string | null,
    name: event.name,
    ...albumOf(event.id),
  }));
  const unsorted = albumOf(null);
  if (unsorted.guestCount + unsorted.proCount > 0) {
    rows.push({ eventId: null, name: "Unsorted", ...unsorted });
  }
  return Promise.all(
    rows.map(async ({ newest, ...row }) => ({
      ...row,
      coverUrl: newest
        ? await storage.signGet(newest.newestThumb, THUMB_LINK_SECONDS)
        : null,
    })),
  );
}

// ------------------------------------------------------------------- jobs

/**
 * PHOTO_PURGE: removes a deleted photo's files and takes its bytes off the
 * wedding's total, once.
 */
export async function purgePhoto(
  job: Pick<JobDoc, "payload">,
  { storage = getStorage(), now = new Date() }: Options = {},
): Promise<void> {
  const { Photo } = await models();
  const photo = await Photo.findOne({
    _id: String(job.payload.photoId),
    status: "DELETED",
  });
  if (!photo || photo.purgedAt) return;
  await Promise.all([
    storage.remove(photo.key),
    storage.remove(photo.thumbKey),
  ]);
  const { modifiedCount } = await Photo.updateOne(
    { _id: photo._id, purgedAt: { $exists: false } },
    { $set: { purgedAt: now } },
  );
  if (modifiedCount === 1 && photo.readyAt) {
    await addStorageBytes(photo.weddingId.toString(), -photo.bytes);
  }
}

/**
 * UPLOAD_CLEANUP: removes the wedding's reservations that were never
 * confirmed within an hour, and any files they left behind.
 */
export async function cleanUpUploads(
  job: Pick<JobDoc, "payload">,
  { storage = getStorage(), now = new Date() }: Options = {},
): Promise<void> {
  const { Photo } = await models();
  const stale = await Photo.find({
    weddingId: String(job.payload.weddingId),
    status: "PENDING",
    createdAt: { $lt: new Date(now.getTime() - PENDING_MAX_AGE_MS) },
  });
  for (const photo of stale) {
    await Promise.all([
      storage.remove(photo.key),
      storage.remove(photo.thumbKey),
    ]);
    await Photo.deleteOne({ _id: photo._id, status: "PENDING" });
  }
}

/** What the job runner can run for the gallery. */
export const galleryJobHandlers: JobHandlers = {
  PHOTO_PURGE: (job) => purgePhoto(job),
  UPLOAD_CLEANUP: (job) => cleanUpUploads(job),
};

// ----------------------------------------------------------- event delete

/**
 * Deleting an event moves its photos to Unsorted (Database Design "What
 * happens on delete"); they're counted in the delete check.
 */
export const photoEventLinks: EventLinks = {
  async check(ctx, eventId) {
    const { Photo } = await models();
    const photos = await Photo.countDocuments({
      weddingId: ctx.weddingId,
      eventId,
      status: { $ne: "DELETED" },
    });
    return {
      willUnlink: { tasks: 0, paidExpenses: 0, photos, guests: 0 },
    };
  },
  async unlink(ctx, eventId, session: ClientSession) {
    const { Photo } = await models();
    await Photo.updateMany(
      { weddingId: ctx.weddingId, eventId },
      { $unset: { eventId: 1 } },
      { session },
    );
  },
};
