// Mongoose schema and indexes for guests: one document per household
// (docs/Database Design v1.md, "guests"). Private to the guests module:
// other code must not import this file.
import type { Model, Mongoose, Types } from "mongoose";

export const SIDES = ["BRIDE", "GROOM"] as const;
export type Side = (typeof SIDES)[number];

export const INVITE_STATUSES = ["NOT_SENT", "SENT", "OPENED"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const RSVP_STATUSES = ["ATTENDING", "NOT_ATTENDING"] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

/** Database Design: primary guest plus companions, 1–20. */
export const MAX_ALLOWED_COUNT = 20;

export interface GuestDoc {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  /** "Ramesh Sharma family". */
  name: string;
  /** E.164, unique per wedding. */
  phone: string;
  /** Lowercase. */
  email?: string;
  side: Side;
  allowedCount: number;
  /** At least one when saved by an organiser. */
  invitedEventIds: Types.ObjectId[];
  /** No entry for an event means Pending. Written by the RSVP page (Phase 2). */
  rsvp: {
    eventId: Types.ObjectId;
    status: RsvpStatus;
    count: number;
    respondedAt: Date;
  }[];
  notes?: string;
  /** 32 random bytes, base64url: the household's invitation link. */
  token: string;
  inviteStatus: InviteStatus;
  sentAt?: Date;
  sentVia?: ("EMAIL" | "WHATSAPP")[];
  firstOpenedAt?: Date;
  lastReminderAt?: Date;
  uploadCount: number;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export function guestModels(mongoose: Mongoose): { Guest: Model<GuestDoc> } {
  const existing = mongoose.models.Guest as Model<GuestDoc> | undefined;
  if (existing) return { Guest: existing };

  const { Schema } = mongoose;
  const { ObjectId } = Schema.Types;
  const schema = new Schema<GuestDoc>(
    {
      weddingId: { type: ObjectId, required: true, ref: "Wedding" },
      name: { type: String, required: true, trim: true, maxlength: 100 },
      phone: { type: String, required: true },
      email: { type: String, lowercase: true, trim: true },
      side: { type: String, required: true, enum: SIDES },
      allowedCount: {
        type: Number,
        required: true,
        min: 1,
        max: MAX_ALLOWED_COUNT,
        validate: { validator: Number.isInteger, message: "Whole number" },
      },
      invitedEventIds: { type: [ObjectId], ref: "Event", default: [] },
      rsvp: {
        type: [
          {
            _id: false,
            eventId: { type: ObjectId, required: true, ref: "Event" },
            status: { type: String, required: true, enum: RSVP_STATUSES },
            count: { type: Number, required: true, min: 0 },
            respondedAt: { type: Date, required: true },
          },
        ],
        default: [],
      },
      notes: { type: String, maxlength: 2000 },
      token: { type: String, required: true },
      inviteStatus: {
        type: String,
        required: true,
        enum: INVITE_STATUSES,
        default: "NOT_SENT",
      },
      sentAt: Date,
      sentVia: {
        type: [String],
        enum: ["EMAIL", "WHATSAPP"],
        default: undefined,
      },
      firstOpenedAt: Date,
      lastReminderAt: Date,
      uploadCount: { type: Number, required: true, default: 0, min: 0 },
      createdBy: { type: ObjectId, required: true, ref: "User" },
      updatedBy: { type: ObjectId, required: true, ref: "User" },
    },
    { timestamps: true },
  );
  // Database Design "Indexes".
  schema.index({ token: 1 }, { unique: true });
  schema.index({ weddingId: 1, phone: 1 }, { unique: true });
  schema.index({ weddingId: 1, side: 1, name: 1 });
  schema.index({ weddingId: 1, invitedEventIds: 1 });
  schema.index({ weddingId: 1, inviteStatus: 1 });
  // The only text index allowed on the collection (Database Design). The
  // search box matches any part of a name or phone, which a text index
  // can't, so it isn't used for that (decision 80).
  schema.index({ name: "text", phone: "text" });

  return { Guest: mongoose.model<GuestDoc>("Guest", schema, "guests") };
}

/** Builds the indexes declared above, for the setup script (decision 68). */
export async function createGuestIndexes(mongoose: Mongoose): Promise<void> {
  await guestModels(mongoose).Guest.createIndexes();
}
