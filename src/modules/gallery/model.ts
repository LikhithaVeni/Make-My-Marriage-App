// Mongoose schema and indexes for photos (docs/Database Design v1.md,
// "photos"). Private to the gallery module: other code must not import this
// file.
import type { Model, Mongoose, Types } from "mongoose";

export const ALBUMS = ["GUEST", "PRO"] as const;
export type Album = (typeof ALBUMS)[number];
export const PHOTO_STATUSES = ["PENDING", "READY", "DELETED"] as const;
export type PhotoStatus = (typeof PHOTO_STATUSES)[number];
export const UPLOADER_KINDS = ["GUEST", "USER", "QR"] as const;
export type UploaderKind = (typeof UPLOADER_KINDS)[number];

export interface PhotoDoc {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  /** Empty = Unsorted (its event was deleted). */
  eventId?: Types.ObjectId;
  album: Album;
  uploader: {
    kind: UploaderKind;
    /** guests._id or users._id; empty for QR uploads. */
    id?: Types.ObjectId;
    /** Copied for display. */
    name: string;
  };
  /** R2 object key, full size. */
  key: string;
  thumbKey: string;
  /** Full + thumbnail: as declared while PENDING, as stored once READY. */
  bytes: number;
  width: number;
  height: number;
  status: PhotoStatus;
  readyAt?: Date;
  deletedAt?: Date;
  deletedBy?: { kind: "GUEST" | "USER"; id: Types.ObjectId };
  /** When the purge job removed the files and took off the bytes. */
  purgedAt?: Date;
  /** For QR abuse checks; removed 30 days after the wedding. */
  uploadIp?: string;
  createdAt: Date;
  updatedAt: Date;
}

export function photoModels(mongoose: Mongoose): { Photo: Model<PhotoDoc> } {
  const existing = mongoose.models.Photo as Model<PhotoDoc> | undefined;
  if (existing) return { Photo: existing };

  const { Schema } = mongoose;
  const { ObjectId } = Schema.Types;
  const schema = new Schema<PhotoDoc>(
    {
      weddingId: { type: ObjectId, required: true, ref: "Wedding" },
      eventId: { type: ObjectId, ref: "Event" },
      album: { type: String, required: true, enum: ALBUMS },
      uploader: {
        type: new Schema(
          {
            kind: { type: String, required: true, enum: UPLOADER_KINDS },
            id: ObjectId,
            name: { type: String, required: true, maxlength: 120 },
          },
          { _id: false },
        ),
        required: true,
      },
      key: { type: String, required: true },
      thumbKey: { type: String, required: true },
      bytes: { type: Number, required: true, min: 0 },
      width: { type: Number, required: true, min: 1 },
      height: { type: Number, required: true, min: 1 },
      status: { type: String, required: true, enum: PHOTO_STATUSES },
      readyAt: Date,
      deletedAt: Date,
      deletedBy: {
        type: new Schema(
          {
            kind: { type: String, required: true, enum: ["GUEST", "USER"] },
            id: { type: ObjectId, required: true },
          },
          { _id: false },
        ),
      },
      purgedAt: Date,
      uploadIp: String,
    },
    { timestamps: true },
  );
  // Database Design "Indexes": gallery pages newest first; a guest's own
  // photos; stale upload cleanup.
  schema.index({ weddingId: 1, eventId: 1, album: 1, status: 1, _id: -1 });
  schema.index({ "uploader.id": 1, status: 1 });
  schema.index(
    { status: 1, createdAt: 1 },
    { partialFilterExpression: { status: "PENDING" } },
  );
  // The QR page's 60 photos an hour per IP (decision 111).
  schema.index(
    { uploadIp: 1, createdAt: 1 },
    { partialFilterExpression: { uploadIp: { $exists: true } } },
  );

  return { Photo: mongoose.model<PhotoDoc>("Photo", schema, "photos") };
}

/** Builds the indexes declared above, for the setup script (decision 68). */
export async function createPhotoIndexes(mongoose: Mongoose): Promise<void> {
  await photoModels(mongoose).Photo.createIndexes();
}
