// Mongoose schema and indexes for notifications (docs/Database Design v1.md,
// "notifications"). Private to the notifications module: other code must not
// import this file.
import type { Model, Mongoose, Types } from "mongoose";

export const NOTIFICATION_TYPES = [
  "TASK_ASSIGNED",
  "RSVP_RECEIVED",
  "GUEST_UPLOAD_SUMMARY",
  "JOB_FAILED",
  "MEMBER_JOINED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationDoc {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  recipientId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body?: string;
  /** An in-app path, e.g. "/tasks/66a…". */
  link?: string;
  readAt?: Date;
  createdAt: Date;
}

export function notificationModels(mongoose: Mongoose): {
  Notification: Model<NotificationDoc>;
} {
  const existing = mongoose.models.Notification as
    Model<NotificationDoc> | undefined;
  if (existing) return { Notification: existing };

  const { Schema } = mongoose;
  const { ObjectId } = Schema.Types;
  const schema = new Schema<NotificationDoc>(
    {
      weddingId: { type: ObjectId, required: true, ref: "Wedding" },
      recipientId: { type: ObjectId, required: true, ref: "User" },
      type: { type: String, required: true, enum: NOTIFICATION_TYPES },
      title: { type: String, required: true, maxlength: 200 },
      body: { type: String, maxlength: 1000 },
      link: { type: String, maxlength: 200 },
      readAt: Date,
    },
    { timestamps: { createdAt: true, updatedAt: false } },
  );
  // Database Design "Indexes": the bell's list and unread count.
  schema.index({ recipientId: 1, readAt: 1, _id: -1 });

  return {
    Notification: mongoose.model<NotificationDoc>(
      "Notification",
      schema,
      "notifications",
    ),
  };
}

/** Builds the indexes declared above, for the setup script (decision 68). */
export async function createNotificationIndexes(
  mongoose: Mongoose,
): Promise<void> {
  await notificationModels(mongoose).Notification.createIndexes();
}
