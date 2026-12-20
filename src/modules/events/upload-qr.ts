// The event QR code for guest uploads (PRD F7 and "Share QR codes"; API
// Design `POST /events/{id}/upload-token`, `GET /events/{id}/qr`; System
// Design "QR codes"). Each event has a random upload token; its QR code opens
// `/u/{token}`, an upload-only page for that event's guest album. An Admin
// prints it for the venue and can replace it, which stops the old one
// working. Private to the events module: callers use index.ts.
import "server-only";

import { randomBytes } from "node:crypto";

import QRCode from "qrcode";

import { quoted, recordActivity } from "@/modules/activity";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { getPublicEnv } from "@/platform/public-env";
import type { WeddingContext } from "@/platform/rbac";

import { eventModels } from "./model";

async function models() {
  return eventModels(await connectDb());
}

const notFound = () =>
  new AppError("NOT_FOUND", 404, "This event doesn't exist.");

/** Database Design "Tokens": 32 random bytes, base64url (43 characters). */
export function newUploadToken(): string {
  return randomBytes(32).toString("base64url");
}

/** A token as it could appear in a link: base64url, at most 64 characters. */
function isTokenShaped(token: string): boolean {
  return /^[A-Za-z0-9_-]{16,64}$/.test(token);
}

/** The upload page an event's QR code opens. */
export function uploadUrlOf(token: string): string {
  return `${getPublicEnv().appUrl}/u/${token}`;
}

/** The event an upload token belongs to, or null for an unknown one. */
export async function eventForUploadToken(
  token: string,
): Promise<{ eventId: string; weddingId: string; name: string } | null> {
  if (!isTokenShaped(token)) return null;
  const { Event } = await models();
  const event = await Event.findOne(
    { uploadToken: token },
    { weddingId: 1, name: 1 },
  );
  if (!event) return null;
  return {
    eventId: event._id.toString(),
    weddingId: event.weddingId.toString(),
    name: event.name,
  };
}

async function findEvent(ctx: WeddingContext, id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id)) throw notFound();
  const { Event } = await models();
  const event = await Event.findOne({ _id: id, weddingId: ctx.weddingId });
  if (!event) throw notFound();
  return event;
}

/**
 * `POST /events/{id}/upload-token` (Admin): a new token, so printed copies of
 * the old QR code stop working. Returns the new upload page.
 */
export async function regenerateUploadToken(
  ctx: WeddingContext,
  id: string,
): Promise<{ uploadUrl: string }> {
  const event = await findEvent(ctx, id);
  const token = newUploadToken();
  const { Event } = await models();
  await Event.updateOne(
    { _id: event._id, weddingId: ctx.weddingId },
    { $set: { uploadToken: token } },
  );
  await recordActivity(ctx, {
    action: "UPDATE",
    entity: { type: "EVENT", id: event._id.toString(), label: event.name },
    did: `replaced the photo upload QR code of ${quoted(event.name)}`,
  });
  return { uploadUrl: uploadUrlOf(token) };
}

export type QrFormat = "svg" | "png";

/**
 * `GET /events/{id}/qr?format=svg|png` (Admin): the event's upload QR code
 * for printing. Medium error correction survives a crease or a smudge;
 * dark maroon on white scans like black (design system `accent`).
 */
export async function uploadQrCode(
  ctx: WeddingContext,
  id: string,
  format: QrFormat,
): Promise<{ eventName: string; body: string | Buffer }> {
  const event = await findEvent(ctx, id);
  const url = uploadUrlOf(event.uploadToken);
  const options = {
    errorCorrectionLevel: "M" as const,
    margin: 2,
    color: { dark: "#4a0b10", light: "#ffffff" },
  };
  const body =
    format === "svg"
      ? await QRCode.toString(url, { ...options, type: "svg" })
      : await QRCode.toBuffer(url, { ...options, type: "png", width: 1200 });
  return { eventName: event.name, body };
}
