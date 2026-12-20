// Gallery business logic, part 1: storage and uploads (System Design "File
// uploads, gallery and exports"; API Design "Gallery and upload endpoints";
// decision 92). Organisers reserve up to 20 uploads at a time and get signed
// PUT links, the browser sends the files straight to R2, then confirms them.
// Deleting hides a photo at once and a job removes its files. Callers outside
// this module reach it only through index.ts.
import "server-only";

import { type ClientSession, Types } from "mongoose";

import {
  quoted,
  recordActivity,
  recordGuestActivity,
} from "@/modules/activity";
import { findUsersByIds } from "@/modules/auth";
import {
  eventCoverUrls,
  eventForUploadToken,
  eventNamesOf,
  type EventLinks,
} from "@/modules/events";
import { addStorageBytes, getWedding } from "@/modules/wedding";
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
  type ReserveQrUploadsInput,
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

/** Who an upload is for and from: an organiser, a guest link or a QR code. */
interface UploadTarget {
  weddingId: string;
  eventId: string;
  album: Album;
  uploader: { kind: UploaderKind; id?: string; name: string };
  /** QR uploads only, for the per-IP limit (Database Design). */
  uploadIp?: string;
}

/** 415 and 413 before anything is recorded (API Design). */
function checkFiles(files: ReserveUploadsInput["files"]): void {
  for (const file of files) {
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
}

/**
 * Records each photo as PENDING, queues the cleanup of whatever is never
 * confirmed and returns signed PUT links for the file and its thumbnail,
 * valid 10 minutes. The caller has checked who may upload where.
 */
async function reserveFor(
  target: UploadTarget,
  files: ReserveUploadsInput["files"],
  { storage = getStorage(), now = new Date() }: Options,
): Promise<{ uploads: ReservedUpload[] }> {
  const { Photo } = await models();
  const docs = files.map((file) => {
    const photo = new Photo({
      weddingId: target.weddingId,
      eventId: target.eventId,
      album: target.album,
      uploader: target.uploader,
      key: "-",
      thumbKey: "-",
      bytes: file.bytes + file.thumbBytes,
      width: file.width,
      height: file.height,
      status: "PENDING",
      ...(target.uploadIp && { uploadIp: target.uploadIp }),
    });
    Object.assign(
      photo,
      keysOf(
        target.weddingId,
        target.eventId,
        target.album,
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
      weddingId: target.weddingId,
      payload: { weddingId: target.weddingId },
      idempotencyKey: `UPLOAD_CLEANUP:${target.weddingId}:${hourStart}`,
      runAfter: new Date(hourStart + HOUR_MS + PENDING_MAX_AGE_MS + 60_000),
    },
    { now },
  );

  const expiresAt = new Date(
    now.getTime() + UPLOAD_LINK_SECONDS * 1000,
  ).toISOString();
  const uploads = await Promise.all(
    docs.map(async (photo, i) => {
      const file = files[i]!;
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

/**
 * `POST /photos/uploads`: checks the album, event, types and sizes, records
 * each photo as PENDING and returns signed PUT links for the file and its
 * thumbnail, valid 10 minutes. Queues a cleanup for whatever is never
 * confirmed.
 */
export async function reservePhotoUploads(
  ctx: WeddingContext,
  input: ReserveUploadsInput,
  options: Options = {},
): Promise<{ uploads: ReservedUpload[] }> {
  if (!canUpload(ctx, input.album)) {
    throw forbidden(
      input.album === "PRO"
        ? "Only Admins and the photographer can upload to the professional album."
        : "Only Admins and Managers can upload to the guest album here.",
    );
  }
  checkFiles(input.files);
  const events = await eventNamesOf(ctx);
  if (!events.some((event) => event.id === input.eventId)) {
    throw new AppError("VALIDATION_FAILED", 400, "Choose an event.", {
      fields: { eventId: "Choose one of this wedding's events" },
    });
  }
  const [user] = await findUsersByIds([ctx.userId]);
  return reserveFor(
    {
      weddingId: ctx.weddingId,
      eventId: input.eventId,
      album: input.album,
      uploader: { kind: "USER", id: ctx.userId, name: user?.name ?? "Someone" },
    },
    input.files,
    options,
  );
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
 * Confirms the reserved photos matching `filter`: checks each one's two
 * files are in storage (HEAD), marks it READY and adds its bytes to the
 * wedding. Confirming again is harmless. Anything not matching, or a
 * reservation already cleaned up, is 404, and the browser starts that photo
 * over. Returns the photos confirmed by this call, for the activity log.
 */
async function confirmUploads(
  weddingId: string,
  filter: Record<string, unknown>,
  photoIds: string[],
  { storage = getStorage(), now = new Date() }: Options,
): Promise<{ result: CompleteResult; confirmed: PhotoDoc[] }> {
  const ids = [...new Set(photoIds)];
  const { Photo } = await models();
  const photos = await Photo.find({
    ...filter,
    _id: { $in: ids },
    weddingId,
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
  if (addedBytes > 0) await addStorageBytes(weddingId, addedBytes);

  // Keep the caller's order.
  const order = (list: string[]) => ids.filter((id) => list.includes(id));
  return {
    result: {
      ready: order(result.ready),
      missing: order(result.missing),
      rejected: order(result.rejected),
    },
    confirmed,
  };
}

/** "uploaded 3 photos to the guest album of 'Haldi'". */
function uploadedWhat(confirmed: PhotoDoc[], eventName?: string): string {
  const what =
    confirmed.length === 1 ? "a photo" : `${confirmed.length} photos`;
  const album =
    confirmed[0]!.album === "PRO"
      ? "the professional album"
      : "the guest album";
  return `uploaded ${what} to ${album}${eventName ? ` of ${quoted(eventName)}` : ""}`;
}

/**
 * `POST /photos/complete`: confirms photos the caller reserved and writes
 * one activity entry per call. Only the person who reserved a photo
 * confirms it.
 */
export async function completePhotoUploads(
  ctx: WeddingContext,
  input: CompleteUploadsInput,
  options: Options = {},
): Promise<CompleteResult> {
  const { result, confirmed } = await confirmUploads(
    ctx.weddingId,
    { "uploader.kind": "USER", "uploader.id": ctx.userId },
    input.photoIds,
    options,
  );
  if (confirmed.length > 0) {
    const first = confirmed[0]!;
    const eventName = (await eventNamesOf(ctx)).find(
      (event) => event.id === first.eventId?.toString(),
    )?.name;
    await recordActivity(ctx, {
      action: "UPLOAD",
      entity: {
        type: "PHOTO",
        id: first._id.toString(),
        label: eventName ?? "Unsorted",
      },
      did: uploadedWhat(confirmed, eventName),
    });
  }
  return result;
}

/** API Design: QR pages take at most 60 photos an hour per IP. */
export const QR_PHOTOS_PER_HOUR = 60;
/** How a QR upload is credited: there's no name behind a QR code. */
export const QR_UPLOADER_NAME = "Guest";

const unknownQr = () =>
  new AppError("NOT_FOUND", 404, "This QR code isn't valid any more.");

/** What the QR upload page shows (API Design `GET /public/u/{eventToken}`). */
export interface QrUploadPage {
  eventName: string;
  weddingTitle: string;
}

/** The event and wedding behind a QR code, or null for an unknown one. */
export async function qrUploadPage(
  token: string,
): Promise<QrUploadPage | null> {
  const event = await eventForUploadToken(token);
  if (!event) return null;
  const wedding = await getWedding({ weddingId: event.weddingId });
  return { eventName: event.name, weddingTitle: wedding.title };
}

/**
 * `POST /public/u/{eventToken}/uploads`: like `POST /photos/uploads`, always
 * to that event's guest album, with no account. Each IP may add 60 photos an
 * hour (429 RATE_LIMITED), counted from its reservations.
 */
export async function reserveQrUploads(
  token: string,
  input: ReserveQrUploadsInput,
  ip: string,
  options: Options = {},
): Promise<{ uploads: ReservedUpload[] }> {
  const event = await eventForUploadToken(token);
  if (!event) throw unknownQr();
  checkFiles(input.files);

  const now = options.now ?? new Date();
  const { Photo } = await models();
  const since = new Date(now.getTime() - HOUR_MS);
  const recent = await Photo.find(
    { uploadIp: ip, "uploader.kind": "QR", createdAt: { $gt: since } },
    { createdAt: 1 },
  )
    .sort({ createdAt: 1 })
    .limit(QR_PHOTOS_PER_HOUR);
  if (recent.length + input.files.length > QR_PHOTOS_PER_HOUR) {
    // Room frees up an hour after the oldest of the last hour's photos.
    const oldest = recent[0]?.createdAt ?? now;
    const retryAfterSeconds = Math.max(
      60,
      Math.ceil((oldest.getTime() + HOUR_MS - now.getTime()) / 1000),
    );
    const left = Math.max(0, QR_PHOTOS_PER_HOUR - recent.length);
    throw new AppError(
      "RATE_LIMITED",
      429,
      left > 0
        ? `You can add ${left} more ${left === 1 ? "photo" : "photos"} this hour. Choose fewer, or try again later.`
        : "You've added a lot of photos from this phone. Please try again in an hour.",
      { retryAfterSeconds, remaining: left },
    );
  }

  return reserveFor(
    {
      weddingId: event.weddingId,
      eventId: event.eventId,
      album: "GUEST",
      uploader: { kind: "QR", name: QR_UPLOADER_NAME },
      uploadIp: ip,
    },
    input.files,
    { ...options, now },
  );
}

/**
 * `POST /public/u/{eventToken}/uploads/complete`: confirms QR uploads to
 * that event, logged as "A guest uploaded … with the event QR code".
 */
export async function completeQrUploads(
  token: string,
  input: CompleteUploadsInput,
  options: Options = {},
): Promise<CompleteResult> {
  const event = await eventForUploadToken(token);
  if (!event) throw unknownQr();
  const { result, confirmed } = await confirmUploads(
    event.weddingId,
    { eventId: event.eventId, album: "GUEST", "uploader.kind": "QR" },
    input.photoIds,
    options,
  );
  if (confirmed.length > 0) {
    await recordGuestActivity(
      { weddingId: event.weddingId, name: "A guest" },
      {
        action: "UPLOAD",
        entity: {
          type: "PHOTO",
          id: confirmed[0]!._id.toString(),
          label: event.name,
        },
        did: `${uploadedWhat(confirmed, event.name)} with the event QR code`,
      },
    );
  }
  return result;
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
  /**
   * The album's own cover photo, signed for an hour; null shows the floral
   * frame with the event's name (decision 94).
   */
  coverUrl: string | null;
}

/**
 * `GET /photos/albums`: per event, in schedule order, its guest and
 * professional photo counts and its cover; then Unsorted when it has photos.
 */
export async function photoAlbums(
  ctx: WeddingContext,
  { storage }: Pick<Options, "storage"> = {},
): Promise<AlbumSummary[]> {
  const { Photo } = await models();
  const [groups, events, covers] = await Promise.all([
    Photo.aggregate<{
      _id: { eventId: Types.ObjectId | null; album: Album };
      count: number;
    }>([
      {
        $match: {
          weddingId: new Types.ObjectId(ctx.weddingId),
          status: "READY",
        },
      },
      {
        $group: {
          _id: { eventId: { $ifNull: ["$eventId", null] }, album: "$album" },
          count: { $sum: 1 },
        },
      },
    ]),
    eventNamesOf(ctx),
    eventCoverUrls(ctx, { storage }),
  ]);
  const counts = (eventId: string | null) => {
    const count = (album: Album) =>
      groups.find(
        (group) =>
          (group._id.eventId?.toString() ?? null) === eventId &&
          group._id.album === album,
      )?.count ?? 0;
    return { guestCount: count("GUEST"), proCount: count("PRO") };
  };

  const albums: AlbumSummary[] = events.map((event) => ({
    eventId: event.id,
    name: event.name,
    ...counts(event.id),
    coverUrl: covers[event.id] ?? null,
  }));
  const unsorted = counts(null);
  if (unsorted.guestCount + unsorted.proCount > 0) {
    albums.push({
      eventId: null,
      name: "Unsorted",
      ...unsorted,
      coverUrl: null,
    });
  }
  return albums;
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
