import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  getCurrentSession,
  signup,
  verifyEmail,
  type StartedSession,
} from "@/modules/auth";
import {
  createEvent,
  createEventSchema,
  getEvent,
  regenerateUploadToken,
  uploadQrCode,
} from "@/modules/events";
import {
  completePhotoUploads,
  completeQrUploads,
  completeUploadsSchema,
  QR_PHOTOS_PER_HOUR,
  qrUploadPage,
  reserveQrUploads,
  reserveQrUploadsSchema,
} from "@/modules/gallery";
import { createWedding } from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import type { WeddingContext } from "@/platform/rbac";
import type { Storage } from "@/platform/storage";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// Event QR codes for guest uploads (PRD F7; API Design `POST
// /events/{id}/upload-token`, `GET /events/{id}/qr`, `/public/u/{eventToken}`;
// decision 111).

vi.setConfig({ testTimeout: 60_000 });

let db: Awaited<ReturnType<typeof startTestDb>> | undefined;

beforeAll(async () => {
  if (!TEST_DB_URI) return;
  db = await startTestDb("gallery_qr");
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

function fakeStorage() {
  const files = new Map<string, number>();
  const storage: Storage = {
    signPut: async (key, contentType, seconds) =>
      `https://r2.test/${key}?put&type=${contentType}&s=${seconds}`,
    signGet: async (key, seconds) => `https://r2.test/${key}?get&s=${seconds}`,
    sizeOf: async (key) => files.get(key) ?? null,
    remove: async (key) => {
      files.delete(key);
    },
  };
  return { storage, files };
}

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
      { ip: "203.0.113.71", userAgent: "vitest" },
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

const tokenOf = (uploadUrl: string) => uploadUrl.split("/u/")[1]!;

const file = (clientId: string) => ({
  clientId,
  contentType: "image/jpeg",
  bytes: 512_340,
  thumbBytes: 41_200,
  width: 2000,
  height: 1333,
});

const files = (n: number, prefix = "f") =>
  Array.from({ length: n }, (_, i) => file(`${prefix}${i}`));

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error("Expected an AppError");
}

async function collection(name: string) {
  return (await connectDb()).connection.db!.collection(name);
}

describe("upload QR schema", () => {
  it("takes only files: the token names the event and the album is GUEST", () => {
    const parsed = reserveQrUploadsSchema.parse({
      eventId: "0123456789abcdef01234567",
      album: "PRO",
      files: [file("a")],
    });
    expect(parsed).toEqual({ files: [file("a")] });
    expect(reserveQrUploadsSchema.safeParse({ files: files(21) }).success).toBe(
      false,
    );
  });
});

describe.skipIf(!TEST_DB_URI)("event upload QR codes", () => {
  let ctx: WeddingContext;
  let eventId: string;
  let token: string;

  beforeAll(async () => {
    ctx = await adminWithWedding("qr");
    const event = await eventIn(ctx, "Sangeet");
    eventId = event.id;
    token = tokenOf((await getEvent(ctx, eventId)).uploadUrl!);
  });

  it("opens the upload page from the token; replacing it stops the old one", async () => {
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(await qrUploadPage(token)).toEqual({
      eventName: "Sangeet",
      weddingTitle: "KaLi's era",
    });
    expect(await qrUploadPage("not-a-real-token-at-all-xx")).toBeNull();
    expect(await qrUploadPage("../../etc")).toBeNull();

    const { uploadUrl } = await regenerateUploadToken(ctx, eventId);
    const fresh = tokenOf(uploadUrl);
    expect(fresh).not.toBe(token);
    expect(await qrUploadPage(token)).toBeNull();
    expect(await qrUploadPage(fresh)).toMatchObject({ eventName: "Sangeet" });
    expect((await getEvent(ctx, eventId)).uploadUrl).toBe(uploadUrl);

    const log = await collection("activityLog");
    expect(
      await log.findOne({
        summary: /replaced the photo upload QR code of 'Sangeet'/,
      }),
    ).not.toBeNull();
    token = fresh;
  });

  it("draws the QR code as SVG or PNG, only for this wedding's events", async () => {
    const svg = await uploadQrCode(ctx, eventId, "svg");
    expect(svg.eventName).toBe("Sangeet");
    expect(String(svg.body)).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
    const png = await uploadQrCode(ctx, eventId, "png");
    expect((png.body as Buffer).subarray(1, 4).toString()).toBe("PNG");

    const other = await adminWithWedding("qr-other");
    expect(
      (await failure(uploadQrCode(other, eventId, "svg"))).httpStatus,
    ).toBe(404);
    expect(
      (await failure(regenerateUploadToken(other, eventId))).httpStatus,
    ).toBe(404);
  });

  it("uploads to the event's guest album as a guest, and only QR confirms QR uploads", async () => {
    const { storage, files: stored } = fakeStorage();
    const { uploads } = await reserveQrUploads(
      token,
      reserveQrUploadsSchema.parse({ files: files(2) }),
      "198.51.100.1",
      { storage },
    );
    expect(uploads).toHaveLength(2);
    const folder = `weddings/${ctx.weddingId}/photos/${eventId}/guest`;
    expect(uploads[0]!.putUrl).toContain(
      `${folder}/${uploads[0]!.photoId}.jpg`,
    );

    const photos = await collection("photos");
    expect(
      await photos.findOne({
        _id: new (await connectDb()).Types.ObjectId(uploads[0]!.photoId),
      }),
    ).toMatchObject({
      status: "PENDING",
      album: "GUEST",
      uploader: { kind: "QR", name: "Guest" },
      uploadIp: "198.51.100.1",
    });

    for (const upload of uploads) {
      stored.set(`${folder}/${upload.photoId}.jpg`, 500_000);
      stored.set(`${folder}/${upload.photoId}_thumb.jpg`, 40_000);
    }
    const ids = uploads.map((upload) => upload.photoId);

    // An organiser's confirm doesn't reach QR uploads.
    expect(
      (
        await failure(
          completePhotoUploads(
            ctx,
            completeUploadsSchema.parse({ photoIds: ids }),
            {
              storage,
            },
          ),
        )
      ).httpStatus,
    ).toBe(404);

    const result = await completeQrUploads(
      token,
      completeUploadsSchema.parse({ photoIds: ids }),
      { storage },
    );
    expect(result).toEqual({ ready: ids, missing: [], rejected: [] });

    const log = await collection("activityLog");
    expect(
      await log.findOne({
        "actor.kind": "GUEST",
        summary:
          "A guest uploaded 2 photos to the guest album of 'Sangeet' with the event QR code",
      }),
    ).not.toBeNull();
  });

  it("allows 60 photos an hour from one IP, then 429 RATE_LIMITED", async () => {
    const { storage } = fakeStorage();
    const ip = "198.51.100.2";
    const reserve = (n: number, from = ip) =>
      reserveQrUploads(
        token,
        reserveQrUploadsSchema.parse({ files: files(n) }),
        from,
        { storage },
      );
    for (let i = 0; i < QR_PHOTOS_PER_HOUR / 20; i++) await reserve(20);

    const over = await failure(reserve(1));
    expect(over).toMatchObject({ code: "RATE_LIMITED", httpStatus: 429 });
    expect(over.details).toMatchObject({ remaining: 0 });
    expect(over.message).toMatch(/try again in an hour/);
    expect(
      (over.details as { retryAfterSeconds: number }).retryAfterSeconds,
    ).toBeGreaterThan(3000);

    // Another phone isn't affected.
    expect((await reserve(1, "198.51.100.3")).uploads).toHaveLength(1);
  });

  it("says how many are left when a batch would go over", async () => {
    const { storage } = fakeStorage();
    const ip = "198.51.100.5";
    for (const n of [20, 20, 15]) {
      await reserveQrUploads(
        token,
        reserveQrUploadsSchema.parse({ files: files(n) }),
        ip,
        { storage },
      );
    }
    const partial = await failure(
      reserveQrUploads(
        token,
        reserveQrUploadsSchema.parse({ files: files(10) }),
        ip,
        { storage },
      ),
    );
    expect(partial.message).toBe(
      "You can add 5 more photos this hour. Choose fewer, or try again later.",
    );
    expect(partial.details).toMatchObject({ remaining: 5 });
  });

  it("refuses unknown QR codes and wrong file types", async () => {
    const { storage } = fakeStorage();
    expect(
      (
        await failure(
          reserveQrUploads(
            "unknown-token-unknown-token-unknown-token-x",
            reserveQrUploadsSchema.parse({ files: files(1) }),
            "198.51.100.6",
            { storage },
          ),
        )
      ).httpStatus,
    ).toBe(404);
    expect(
      (
        await failure(
          completeQrUploads(
            "unknown-token-unknown-token-unknown-token-x",
            completeUploadsSchema.parse({
              photoIds: ["0123456789abcdef01234567"],
            }),
            { storage },
          ),
        )
      ).httpStatus,
    ).toBe(404);
    const gif = await failure(
      reserveQrUploads(
        token,
        reserveQrUploadsSchema.parse({
          files: [{ ...file("g"), contentType: "image/gif" }],
        }),
        "198.51.100.6",
        { storage },
      ),
    );
    expect(gif).toMatchObject({
      code: "UNSUPPORTED_FILE_TYPE",
      httpStatus: 415,
    });
  });
});
