// Event cover photos (decision 94): every event shows the floral frame with
// its name, unless an organiser uploads its own photo. Uploads use the same
// pattern as gallery photos (System Design "Upload flow"; API Design: "The
// same reserve/complete pattern is used for the wedding cover, event
// covers…"): a signed PUT link, the browser sends the file straight to R2,
// then the app checks it's there and saves its key. Private to the events
// module: callers use index.ts.
import "server-only";

import { randomBytes } from "node:crypto";

import { quoted, recordActivity } from "@/modules/activity";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";
import { getStorage, type Storage } from "@/platform/storage";

import { eventModels } from "./model";

/** System Design: upload links last 10 minutes. */
const UPLOAD_SECONDS = 10 * 60;
/** Covers are viewed through links signed for an hour. */
const VIEW_SECONDS = 60 * 60;
const MAX_COVER_BYTES = 10 * 1024 * 1024;

interface Options {
  storage?: Storage;
  now?: Date;
}

async function models() {
  return eventModels(await connectDb());
}

const notFound = () =>
  new AppError("NOT_FOUND", 404, "This event doesn't exist.");

async function findEvent(ctx: WeddingContext, id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id)) throw notFound();
  const { Event } = await models();
  const event = await Event.findOne({ _id: id, weddingId: ctx.weddingId });
  if (!event) throw notFound();
  return event;
}

/** `weddings/{wedding}/covers/{event}-{random}.jpg` (System Design layout). */
const coverPrefix = (ctx: WeddingContext, eventId: string) =>
  `weddings/${ctx.weddingId}/covers/${eventId}-`;

/**
 * Step 1 of changing a cover: a signed link to PUT one JPEG to, valid 10
 * minutes. The browser shrinks the photo first, so covers are always JPEG.
 */
export async function reserveEventCover(
  ctx: WeddingContext,
  eventId: string,
  input: { bytes: number },
  { storage = getStorage(), now = new Date() }: Options = {},
): Promise<{
  key: string;
  putUrl: string;
  headers: { "Content-Type": "image/jpeg" };
  expiresAt: string;
}> {
  const event = await findEvent(ctx, eventId);
  if (input.bytes > MAX_COVER_BYTES) {
    throw new AppError(
      "FILE_TOO_LARGE",
      413,
      "The cover photo must be 10 MB or smaller.",
    );
  }
  const key = `${coverPrefix(ctx, event._id.toString())}${randomBytes(6).toString("hex")}.jpg`;
  return {
    key,
    putUrl: await storage.signPut(key, "image/jpeg", UPLOAD_SECONDS),
    headers: { "Content-Type": "image/jpeg" },
    expiresAt: new Date(now.getTime() + UPLOAD_SECONDS * 1000).toISOString(),
  };
}

/**
 * Step 2: checks the uploaded file is there and not too big, makes it the
 * event's cover and removes the previous one.
 */
export async function setEventCover(
  ctx: WeddingContext,
  eventId: string,
  key: string,
  { storage = getStorage() }: Options = {},
): Promise<void> {
  const event = await findEvent(ctx, eventId);
  const prefix = coverPrefix(ctx, event._id.toString());
  if (
    !key.startsWith(prefix) ||
    !/^[0-9a-f]{12}\.jpg$/.test(key.slice(prefix.length))
  ) {
    throw new AppError("VALIDATION_FAILED", 400, "Upload the cover again.", {
      fields: { key: "Not this event's cover upload" },
    });
  }
  const size = await storage.sizeOf(key);
  if (size === null) {
    throw new AppError(
      "VALIDATION_FAILED",
      400,
      "The cover photo didn't finish uploading. Try again.",
      { fields: { key: "Not uploaded yet" } },
    );
  }
  if (size > MAX_COVER_BYTES) {
    await storage.remove(key);
    throw new AppError(
      "FILE_TOO_LARGE",
      413,
      "The cover photo must be 10 MB or smaller.",
    );
  }
  const previous = event.coverKey;
  if (previous === key) return;
  const { Event } = await models();
  await Event.updateOne(
    { _id: event._id, weddingId: ctx.weddingId },
    { $set: { coverKey: key, updatedBy: ctx.userId } },
  );
  if (previous) await storage.remove(previous).catch(() => undefined);
  await recordActivity(ctx, {
    action: "UPDATE",
    entity: { type: "EVENT", id: event._id.toString(), label: event.name },
    did: `changed the cover photo of ${quoted(event.name)}`,
  });
}

/** Back to the floral frame: forgets the photo and deletes its file. */
export async function removeEventCover(
  ctx: WeddingContext,
  eventId: string,
  { storage = getStorage() }: Options = {},
): Promise<void> {
  const event = await findEvent(ctx, eventId);
  if (!event.coverKey) return;
  const { Event } = await models();
  await Event.updateOne(
    { _id: event._id, weddingId: ctx.weddingId },
    { $unset: { coverKey: 1 }, $set: { updatedBy: ctx.userId } },
  );
  await storage.remove(event.coverKey).catch(() => undefined);
  await recordActivity(ctx, {
    action: "UPDATE",
    entity: { type: "EVENT", id: event._id.toString(), label: event.name },
    did: `went back to the default cover for ${quoted(event.name)}`,
  });
}

/**
 * Signed links to the covers of events that have their own photo, by event
 * id; events without one use the frame. Never throws: if storage isn't
 * reachable the pages still show every event, with the frame.
 */
export async function coverUrlsOf(
  covers: { id: string; coverKey?: string | null }[],
  { storage }: Pick<Options, "storage"> = {},
): Promise<Record<string, string>> {
  const withPhoto = covers.filter((event) => event.coverKey);
  if (withPhoto.length === 0) return {};
  try {
    const store = storage ?? getStorage();
    const entries = await Promise.all(
      withPhoto.map(
        async (event) =>
          [
            event.id,
            await store.signGet(event.coverKey!, VIEW_SECONDS),
          ] as const,
      ),
    );
    return Object.fromEntries(entries);
  } catch (err) {
    console.error("Couldn't sign event covers:", err);
    return {};
  }
}

/** The covers of this wedding's events, by event id (see coverUrlsOf). */
export async function eventCoverUrls(
  ctx: Pick<WeddingContext, "weddingId">,
  options: Pick<Options, "storage"> = {},
): Promise<Record<string, string>> {
  const { Event } = await models();
  const events = await Event.find(
    { weddingId: ctx.weddingId, coverKey: { $exists: true } },
    { coverKey: 1 },
  );
  return coverUrlsOf(
    events.map((event) => ({
      id: event._id.toString(),
      coverKey: event.coverKey,
    })),
    options,
  );
}
