import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  getCurrentSession,
  signup,
  verifyEmail,
  type StartedSession,
} from "@/modules/auth";
import {
  checkEventDelete,
  createEvent,
  createEventSchema,
  deleteEvent,
  eventCoverUrls,
  removeEventCover,
  reserveEventCover,
  setEventCover,
} from "@/modules/events";
import {
  cleanUpUploads,
  completePhotoUploads,
  completeUploadsSchema,
  deletePhoto,
  galleryPolicy,
  listPhotos,
  listPhotosQuerySchema,
  photoAlbums,
  photoDownloadUrl,
  photoEventLinks,
  purgePhoto,
  reservePhotoUploads,
  reserveUploadsSchema,
} from "@/modules/gallery";
import { createWedding } from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { jobModels } from "@/platform/jobs";
import { authorize, type WeddingContext } from "@/platform/rbac";
import type { Storage } from "@/platform/storage";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// System Design "File uploads, gallery and exports"; API Design "Gallery and
// upload endpoints"; Database Design "photos"; decision 92.

vi.setConfig({ testTimeout: 60_000 });

let db: Awaited<ReturnType<typeof startTestDb>> | undefined;

beforeAll(async () => {
  if (!TEST_DB_URI) return;
  db = await startTestDb("gallery_uploads");
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

/** In-memory storage: what was "uploaded", and what was signed or removed. */
function fakeStorage() {
  const files = new Map<string, number>();
  const removed: string[] = [];
  const storage: Storage = {
    signPut: async (key, contentType, seconds) =>
      `https://r2.test/${key}?put&type=${contentType}&s=${seconds}`,
    signGet: async (key, seconds, name) =>
      `https://r2.test/${key}?get&s=${seconds}${name ? `&name=${name}` : ""}`,
    sizeOf: async (key) => files.get(key) ?? null,
    remove: async (key) => {
      removed.push(key);
      files.delete(key);
    },
  };
  return { storage, files, removed };
}

const client = { ip: "203.0.113.70", userAgent: "vitest" };

async function adminWithWedding(tag: string): Promise<WeddingContext> {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  let started!: StartedSession;
  try {
    started = await signup(
      {
        name: "Likhitha",
        email: `likhitha.${tag}@example.com`,
        password: "a-long-password",
      },
      client,
    );
    const link = /verify\?token=([\w-]+)/.exec(
      String(log.mock.calls[0]?.[0]),
    )?.[1];
    await verifyEmail(link!);
    await createWedding((await getCurrentSession(started.token))!.context, {
      brideName: "Likhitha",
      groomName: "Kaushik",
      title: "KaLi's era",
      date: "2028-01-28",
      city: "Hyderabad",
      slug: `kalis-era-${tag}`,
    });
    return (await getCurrentSession(started.token))!.context as WeddingContext;
  } finally {
    log.mockRestore();
  }
}

async function eventIn(ctx: WeddingContext, name: string) {
  return createEvent(
    ctx,
    createEventSchema.parse({
      name,
      startAt: "2028-01-26T19:00:00+05:30",
      endAt: "2028-01-26T23:00:00+05:30",
      venue: { name: "Hall", address: "Road 12" },
    }),
  );
}

const file = (clientId: string, extra: object = {}) => ({
  clientId,
  contentType: "image/jpeg",
  bytes: 512_340,
  thumbBytes: 41_200,
  width: 2000,
  height: 1333,
  ...extra,
});

const reserve = (
  ctx: WeddingContext,
  input: Record<string, unknown>,
  storage: Storage,
  now = new Date(),
) =>
  reservePhotoUploads(ctx, reserveUploadsSchema.parse(input), {
    storage,
    now,
  });

const complete = (ctx: WeddingContext, photoIds: string[], storage: Storage) =>
  completePhotoUploads(ctx, completeUploadsSchema.parse({ photoIds }), {
    storage,
  });

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error("Expected an AppError");
}

async function storageBytesOf(ctx: WeddingContext): Promise<number> {
  const mongoose = await connectDb();
  const wedding = await mongoose.connection
    .db!.collection("weddings")
    .findOne({ _id: new mongoose.Types.ObjectId(ctx.weddingId) });
  return wedding!.storageBytes as number;
}

async function photo(id: string) {
  const mongoose = await connectDb();
  return mongoose.connection
    .db!.collection("photos")
    .findOne({ _id: new mongoose.Types.ObjectId(id) });
}

describe("upload schemas", () => {
  it("takes 1 to 20 photos a call", () => {
    const base = { eventId: "0123456789abcdef01234567", album: "GUEST" };
    expect(reserveUploadsSchema.safeParse({ ...base, files: [] }).success).toBe(
      false,
    );
    const many = Array.from({ length: 21 }, (_, i) => file(`c${i}`));
    expect(
      reserveUploadsSchema.safeParse({ ...base, files: many }).success,
    ).toBe(false);
    expect(
      reserveUploadsSchema.safeParse({ ...base, files: many.slice(0, 20) })
        .success,
    ).toBe(true);
    expect(
      reserveUploadsSchema.safeParse({
        ...base,
        album: "FAMILY",
        files: [file("a")],
      }).success,
    ).toBe(false);
  });

  it("lets every organiser role reach uploads, but only Admins delete any photo", () => {
    const session = (role: "ADMIN" | "MANAGER" | "PHOTOGRAPHER") => ({
      userId: "u",
      weddingId: "w",
      role,
      emailVerified: true,
    });
    for (const role of ["ADMIN", "MANAGER", "PHOTOGRAPHER"] as const) {
      expect(() =>
        authorize(session(role), galleryPolicy, "gallery.upload"),
      ).not.toThrow();
    }
    expect(() =>
      authorize(session("MANAGER"), galleryPolicy, "gallery.delete"),
    ).toThrow();
    expect(() =>
      authorize(session("PHOTOGRAPHER"), galleryPolicy, "gallery.download"),
    ).toThrow();
  });
});

describe.skipIf(!TEST_DB_URI)("photo uploads", () => {
  let ctx: WeddingContext;
  let sangeetId: string;

  beforeAll(async () => {
    ctx = await adminWithWedding("uploads");
    sangeetId = (await eventIn(ctx, "Sangeet")).id;
  });

  it("reserves uploads: PENDING photos, signed links per file, a cleanup queued", async () => {
    const { storage } = fakeStorage();
    const now = new Date("2027-11-15T06:20:00Z");
    const { uploads } = await reserve(
      ctx,
      {
        eventId: sangeetId,
        album: "GUEST",
        files: [file("a1"), file("a2", { contentType: "image/png" })],
      },
      storage,
      now,
    );
    expect(uploads).toHaveLength(2);
    const [a1, a2] = uploads;
    const folder = `weddings/${ctx.weddingId}/photos/${sangeetId}/guest`;
    expect(a1).toMatchObject({
      clientId: "a1",
      putUrl: `https://r2.test/${folder}/${a1!.photoId}.jpg?put&type=image/jpeg&s=600`,
      thumbPutUrl: `https://r2.test/${folder}/${a1!.photoId}_thumb.jpg?put&type=image/jpeg&s=600`,
      headers: { "Content-Type": "image/jpeg" },
      thumbHeaders: { "Content-Type": "image/jpeg" },
      expiresAt: "2027-11-15T06:30:00.000Z",
    });
    expect(a2!.putUrl).toContain(`${a2!.photoId}.png?put&type=image/png`);
    expect(await photo(a1!.photoId)).toMatchObject({
      status: "PENDING",
      album: "GUEST",
      uploader: { kind: "USER", name: "Likhitha" },
      bytes: 512_340 + 41_200,
    });

    // One cleanup for this wedding and hour, at 08:01 UTC: after every
    // reservation from 06:00–07:00 is over an hour old.
    const { Job } = jobModels(await connectDb());
    const jobs = await Job.find({
      type: "UPLOAD_CLEANUP",
      weddingId: ctx.weddingId,
    });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.runAfter.toISOString()).toBe("2027-11-15T08:01:00.000Z");
    await reserve(
      ctx,
      { eventId: sangeetId, album: "GUEST", files: [file("b")] },
      storage,
      new Date("2027-11-15T06:50:00Z"),
    );
    expect(
      await Job.countDocuments({
        type: "UPLOAD_CLEANUP",
        weddingId: ctx.weddingId,
      }),
    ).toBe(1);
  });

  it("refuses wrong albums, types, sizes and events", async () => {
    const { storage } = fakeStorage();
    const manager = { ...ctx, role: "MANAGER" as const };
    const photographer = { ...ctx, role: "PHOTOGRAPHER" as const };
    const one = (extra: object = {}) => ({
      eventId: sangeetId,
      album: "GUEST",
      files: [file("x")],
      ...extra,
    });

    expect(
      (await failure(reserve(manager, one({ album: "PRO" }), storage)))
        .httpStatus,
    ).toBe(403);
    expect(
      (await failure(reserve(photographer, one(), storage))).httpStatus,
    ).toBe(403);
    expect(
      await reserve(photographer, one({ album: "PRO" }), storage),
    ).toMatchObject({ uploads: [{ clientId: "x" }] });

    const heic = await failure(
      reserve(
        ctx,
        one({ files: [file("h", { contentType: "image/heic" })] }),
        storage,
      ),
    );
    expect(heic).toMatchObject({
      code: "UNSUPPORTED_FILE_TYPE",
      httpStatus: 415,
    });
    const big = await failure(
      reserve(
        ctx,
        one({ files: [file("b", { bytes: 10 * 1024 * 1024 + 1 })] }),
        storage,
      ),
    );
    expect(big).toMatchObject({ code: "FILE_TOO_LARGE", httpStatus: 413 });

    const other = await adminWithWedding("uploads-other");
    const theirs = await eventIn(other, "Haldi");
    const wrongEvent = await failure(
      reserve(ctx, one({ eventId: theirs.id }), storage),
    );
    expect(wrongEvent).toMatchObject({
      code: "VALIDATION_FAILED",
      httpStatus: 400,
    });
  });

  it("confirms uploaded photos once, reports missing ones and rejects oversized files", async () => {
    const { storage, files, removed } = fakeStorage();
    const before = await storageBytesOf(ctx);
    const { uploads } = await reserve(
      ctx,
      {
        eventId: sangeetId,
        album: "GUEST",
        files: [file("ok"), file("late"), file("huge")],
      },
      storage,
    );
    const [ok, late, huge] = uploads.map((upload) => {
      const path = new URL(upload.putUrl).pathname.slice(1);
      return {
        id: upload.photoId,
        key: path,
        thumbKey: new URL(upload.thumbPutUrl).pathname.slice(1),
      };
    });
    files.set(ok!.key, 500_000).set(ok!.thumbKey, 40_000);
    files.set(late!.key, 500_000); // thumbnail not there yet
    files.set(huge!.key, 11 * 1024 * 1024).set(huge!.thumbKey, 40_000);

    const ids = [ok!.id, late!.id, huge!.id];
    expect(await complete(ctx, ids.slice(0, 3), storage)).toEqual({
      ready: [ok!.id],
      missing: [late!.id],
      rejected: [huge!.id],
    });
    // Bytes as stored, not as declared; the oversized one is gone.
    expect(await photo(ok!.id)).toMatchObject({
      status: "READY",
      bytes: 540_000,
    });
    expect(await photo(huge!.id)).toBeNull();
    expect(removed).toEqual(
      expect.arrayContaining([huge!.key, huge!.thumbKey]),
    );
    expect(await storageBytesOf(ctx)).toBe(before + 540_000);

    // The browser retries the missing one; confirming the ready one again
    // doesn't count it twice.
    files.set(late!.thumbKey, 40_000);
    expect(await complete(ctx, [ok!.id, late!.id], storage)).toEqual({
      ready: [ok!.id, late!.id],
      missing: [],
      rejected: [],
    });
    expect(await storageBytesOf(ctx)).toBe(before + 1_080_000);

    // Someone else's photo, or one already cleaned up, is 404.
    const manager = {
      ...ctx,
      userId: "0123456789abcdef01234567",
      role: "MANAGER" as const,
    };
    expect(await failure(complete(manager, [ok!.id], storage))).toMatchObject({
      httpStatus: 404,
      details: { photoIds: [ok!.id] },
    });
    expect((await failure(complete(ctx, [huge!.id], storage))).httpStatus).toBe(
      404,
    );
  });

  it("downloads, deletes and purges a photo, taking its bytes off once", async () => {
    const { storage, files, removed } = fakeStorage();
    const { uploads } = await reserve(
      ctx,
      { eventId: sangeetId, album: "PRO", files: [file("p")] },
      storage,
    );
    const id = uploads[0]!.photoId;
    const key = new URL(uploads[0]!.putUrl).pathname.slice(1);
    const thumbKey = new URL(uploads[0]!.thumbPutUrl).pathname.slice(1);
    files.set(key, 600_000).set(thumbKey, 50_000);
    await complete(ctx, [id], storage);
    const before = await storageBytesOf(ctx);

    const download = await photoDownloadUrl(ctx, id, {
      storage,
      now: new Date("2027-11-15T06:00:00Z"),
    });
    expect(download).toEqual({
      url: `https://r2.test/${key}?get&s=3600&name=photo-${id}.jpg`,
      expiresAt: "2027-11-15T07:00:00.000Z",
    });

    // A Photographer deletes only their own professional photos.
    const photographer = {
      ...ctx,
      userId: "0123456789abcdef01234567",
      role: "PHOTOGRAPHER" as const,
    };
    expect((await failure(deletePhoto(photographer, id))).httpStatus).toBe(403);

    await deletePhoto(ctx, id);
    expect(await photo(id)).toMatchObject({
      status: "DELETED",
      deletedBy: { kind: "USER" },
    });
    // Hidden at once: no download, no second delete.
    expect(
      (await failure(photoDownloadUrl(ctx, id, { storage }))).httpStatus,
    ).toBe(404);
    expect((await failure(deletePhoto(ctx, id))).httpStatus).toBe(404);

    const { Job } = jobModels(await connectDb());
    const job = await Job.findOne({
      type: "PHOTO_PURGE",
      "payload.photoId": id,
    });
    expect(job).not.toBeNull();
    await purgePhoto(job!, { storage });
    await purgePhoto(job!, { storage }); // a retried job does nothing more
    expect(removed.filter((k) => k === key || k === thumbKey)).toHaveLength(2);
    expect(files.has(key)).toBe(false);
    expect(await storageBytesOf(ctx)).toBe(before - 650_000);
  });

  it("cleans up reservations never confirmed within an hour", async () => {
    const { storage, files, removed } = fakeStorage();
    const { uploads } = await reserve(
      ctx,
      { eventId: sangeetId, album: "GUEST", files: [file("stale")] },
      storage,
    );
    const id = uploads[0]!.photoId;
    const key = new URL(uploads[0]!.putUrl).pathname.slice(1);
    files.set(key, 100); // a half-finished upload
    const payload = { weddingId: ctx.weddingId };

    await cleanUpUploads({ payload }, { storage, now: new Date() });
    expect(await photo(id)).not.toBeNull(); // not an hour old yet

    await cleanUpUploads(
      { payload },
      { storage, now: new Date(Date.now() + 61 * 60_000) },
    );
    expect(await photo(id)).toBeNull();
    expect(removed).toContain(key);
  });

  it("moves an event's photos to Unsorted when the event is deleted", async () => {
    const { storage, files } = fakeStorage();
    const haldi = await eventIn(ctx, "Haldi");
    const { uploads } = await reserve(
      ctx,
      { eventId: haldi.id, album: "GUEST", files: [file("h")] },
      storage,
    );
    const id = uploads[0]!.photoId;
    files.set(new URL(uploads[0]!.putUrl).pathname.slice(1), 1000);
    files.set(new URL(uploads[0]!.thumbPutUrl).pathname.slice(1), 100);
    await complete(ctx, [id], storage);

    expect(
      (await checkEventDelete(ctx, haldi.id, [photoEventLinks])).willUnlink
        .photos,
    ).toBe(1);
    await deleteEvent(ctx, haldi.id, [photoEventLinks]);
    const moved = await photo(id);
    expect(moved).toMatchObject({ status: "READY" });
    expect(moved!.eventId).toBeUndefined();
  });

  it("lists an album's photos newest first, 60 a page, and summarises every album", async () => {
    const own = await adminWithWedding("listing");
    const { storage, files } = fakeStorage();
    const mehendi = await eventIn(own, "Mehendi");
    const pelli = await eventIn(own, "Pelli");
    const ready = async (
      eventId: string,
      album: "GUEST" | "PRO",
      n: number,
    ) => {
      const { uploads } = await reserve(
        own,
        {
          eventId,
          album,
          files: Array.from({ length: n }, (_, i) => file(`f${i}`)),
        },
        storage,
      );
      for (const upload of uploads) {
        files.set(new URL(upload.putUrl).pathname.slice(1), 1000);
        files.set(new URL(upload.thumbPutUrl).pathname.slice(1), 100);
      }
      await complete(
        own,
        uploads.map((upload) => upload.photoId),
        storage,
      );
      return uploads.map((upload) => upload.photoId);
    };
    const guest = [
      ...(await ready(mehendi.id, "GUEST", 20)),
      ...(await ready(mehendi.id, "GUEST", 20)),
      ...(await ready(mehendi.id, "GUEST", 20)),
      ...(await ready(mehendi.id, "GUEST", 5)),
    ];
    const pro = await ready(mehendi.id, "PRO", 2);

    const query = (input: object) => listPhotosQuerySchema.parse(input);
    const first = await listPhotos(
      own,
      query({ eventId: mehendi.id, album: "GUEST" }),
      { storage },
    );
    expect(first.photos).toHaveLength(60);
    expect(first.photos[0]).toMatchObject({
      id: guest[64],
      eventId: mehendi.id,
      album: "GUEST",
      uploader: { kind: "USER", name: "Likhitha" },
      width: 2000,
      height: 1333,
      canDelete: true,
    });
    expect(first.photos[0]!.thumbUrl).toMatch(/_thumb\.jpg\?get&s=3600$/);
    const second = await listPhotos(
      own,
      query({ eventId: mehendi.id, album: "GUEST", cursor: first.nextCursor }),
      { storage },
    );
    expect(second.photos.map((p) => p.id)).toEqual(guest.slice(0, 5).reverse());
    expect(second.nextCursor).toBeNull();

    // Photographers see professional albums only, and delete only their own.
    const photographer = {
      ...own,
      userId: "0123456789abcdef01234567",
      role: "PHOTOGRAPHER" as const,
    };
    expect(
      (
        await failure(
          listPhotos(photographer, query({ eventId: mehendi.id }), { storage }),
        )
      ).httpStatus,
    ).toBe(403);
    const proPage = await listPhotos(
      photographer,
      query({ eventId: mehendi.id, album: "PRO" }),
      { storage },
    );
    expect(proPage.photos.map((p) => [p.id, p.canDelete])).toEqual([
      [pro[1], false],
      [pro[0], false],
    ]);

    // Albums in schedule order with counts; with no cover photo set they
    // show the floral frame (decision 94). Unsorted appears once it holds
    // photos.
    let albums = await photoAlbums(own, { storage });
    expect(albums.map((a) => [a.name, a.guestCount, a.proCount])).toEqual([
      ["Mehendi", 65, 2],
      ["Pelli", 0, 0],
    ]);
    expect(albums.map((a) => a.coverUrl)).toEqual([null, null]);

    await deleteEvent(own, mehendi.id, [photoEventLinks]);
    albums = await photoAlbums(own, { storage });
    expect(
      albums.map((a) => [a.eventId, a.name, a.guestCount, a.proCount]),
    ).toEqual([
      [pelli.id, "Pelli", 0, 0],
      [null, "Unsorted", 65, 2],
    ]);
    const unsorted = await listPhotos(
      own,
      query({ eventId: "unsorted", album: "PRO" }),
      { storage },
    );
    expect(unsorted.photos.map((p) => p.eventId)).toEqual([null, null]);

    // Another wedding sees none of it.
    const other = await adminWithWedding("listing-other");
    expect(await photoAlbums(other, { storage })).toEqual([]);
    expect((await listPhotos(other, query({}), { storage })).photos).toEqual(
      [],
    );
  });
});

describe.skipIf(!TEST_DB_URI)("event album covers (decision 94)", () => {
  it("uploads, swaps and removes an event's own cover; the frame otherwise", async () => {
    const own = await adminWithWedding("covers");
    const { storage, files, removed } = fakeStorage();
    const sangeet = await eventIn(own, "Sangeet");
    const haldi = await eventIn(own, "Haldi");
    const now = new Date("2028-01-01T10:00:00Z");

    // Step 1: a JPEG link for this event, valid 10 minutes; at most 10 MB.
    const first = await reserveEventCover(
      own,
      sangeet.id,
      { bytes: 300_000 },
      { storage, now },
    );
    expect(first.key).toMatch(
      new RegExp(
        `^weddings/${own.weddingId}/covers/${sangeet.id}-[0-9a-f]{12}\.jpg$`,
      ),
    );
    expect(first.putUrl).toContain("type=image/jpeg&s=600");
    expect(first.expiresAt).toBe("2028-01-01T10:10:00.000Z");
    expect(
      (
        await failure(
          reserveEventCover(
            own,
            sangeet.id,
            { bytes: 11 * 1024 * 1024 },
            {
              storage,
            },
          ),
        )
      ).code,
    ).toBe("FILE_TOO_LARGE");

    // Step 2 needs the file to be there, and only this event's key.
    expect(
      (await failure(setEventCover(own, sangeet.id, first.key, { storage })))
        .code,
    ).toBe("VALIDATION_FAILED");
    files.set(first.key, 300_000);
    expect(
      (await failure(setEventCover(own, haldi.id, first.key, { storage })))
        .code,
    ).toBe("VALIDATION_FAILED");
    await setEventCover(own, sangeet.id, first.key, { storage });

    let albums = await photoAlbums(own, { storage });
    expect(albums.map((a) => [a.name, a.coverUrl])).toEqual([
      ["Sangeet", `https://r2.test/${first.key}?get&s=3600`],
      ["Haldi", null],
    ]);
    expect(await eventCoverUrls(own, { storage })).toEqual({
      [sangeet.id]: `https://r2.test/${first.key}?get&s=3600`,
    });

    // A new cover replaces the old one, whose file is deleted.
    const second = await reserveEventCover(
      own,
      sangeet.id,
      { bytes: 200_000 },
      { storage },
    );
    files.set(second.key, 200_000);
    await setEventCover(own, sangeet.id, second.key, { storage });
    expect(removed).toEqual([first.key]);

    // Back to the frame.
    await removeEventCover(own, sangeet.id, { storage });
    expect(removed).toEqual([first.key, second.key]);
    albums = await photoAlbums(own, { storage });
    expect(albums.map((a) => a.coverUrl)).toEqual([null, null]);

    // Another wedding can't touch these events' covers.
    const other = await adminWithWedding("covers-other");
    expect(
      (
        await failure(
          reserveEventCover(other, sangeet.id, { bytes: 1 }, { storage }),
        )
      ).httpStatus,
    ).toBe(404);
    expect(await eventCoverUrls(other, { storage })).toEqual({});
  });

  it("shows every event with the frame when storage can't sign covers", async () => {
    const own = await adminWithWedding("covers-down");
    const { storage, files } = fakeStorage();
    const pelli = await eventIn(own, "Pelli");
    const { key } = await reserveEventCover(
      own,
      pelli.id,
      { bytes: 1000 },
      { storage },
    );
    files.set(key, 1000);
    await setEventCover(own, pelli.id, key, { storage });
    const broken: Storage = {
      ...storage,
      signGet: async () => {
        throw new Error("R2 is down");
      },
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await eventCoverUrls(own, { storage: broken })).toEqual({});
      expect(
        (await photoAlbums(own, { storage: broken })).map((a) => a.coverUrl),
      ).toEqual([null]);
    } finally {
      quiet.mockRestore();
    }
  });
});
