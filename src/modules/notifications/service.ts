// Notifications business logic: in-app notices for the bell, the emails
// behind them (queued as jobs), and the job handler that sends them (PRD
// "Notifications"; System Design "Background jobs, email queue and
// notifications"; API Design `GET /notifications`, `POST
// /notifications/read`). Callers outside this module reach it only through
// index.ts.
import "server-only";

import { formatDate } from "@/lib/format";
import { findUsersByIds } from "@/modules/auth";
import { connectDb } from "@/platform/db";
import { deliverEmail, type Email } from "@/platform/email";
import {
  type Deferred,
  enqueueJob,
  type JobDoc,
  type JobHandlers,
  reserveEmailSlot,
  runJobNow,
} from "@/platform/jobs";
import { getPublicEnv } from "@/platform/public-env";

import {
  type NotificationDoc,
  notificationModels,
  type NotificationType,
} from "./model";
import type { ListNotificationsQuery, MarkReadInput } from "./schemas";

/** Who's reading: any signed-in organiser. */
interface Reader {
  userId: string;
  weddingId: string;
}

export interface NotificationView {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  notifications: NotificationView[];
  unreadCount: number;
  nextCursor: string | null;
  limit: number;
}

async function models() {
  return notificationModels(await connectDb());
}

function toView(doc: NotificationDoc): NotificationView {
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    body: doc.body ?? null,
    link: doc.link ?? null,
    readAt: doc.readAt?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}

/** The bell's list, newest first, with the unread count (API Design). */
export async function listNotifications(
  reader: Reader,
  query: ListNotificationsQuery,
): Promise<NotificationPage> {
  const { Notification } = await models();
  const mine = { recipientId: reader.userId, weddingId: reader.weddingId };
  const [docs, unreadCount] = await Promise.all([
    Notification.find({
      ...mine,
      ...(query.cursor && { _id: { $lt: query.cursor } }),
    })
      .sort({ _id: -1 })
      .limit(query.limit + 1),
    Notification.countDocuments({ ...mine, readAt: { $exists: false } }),
  ]);
  const page = docs.slice(0, query.limit);
  return {
    notifications: page.map(toView),
    unreadCount,
    nextCursor: docs.length > query.limit ? page.at(-1)!._id.toString() : null,
    limit: query.limit,
  };
}

/** Marks some or all of the reader's notifications read; returns the unread count. */
export async function markNotificationsRead(
  reader: Reader,
  input: MarkReadInput,
  now = new Date(),
): Promise<{ unreadCount: number }> {
  const { Notification } = await models();
  const mine = { recipientId: reader.userId, weddingId: reader.weddingId };
  await Notification.updateMany(
    {
      ...mine,
      readAt: { $exists: false },
      ...("ids" in input && { _id: { $in: input.ids } }),
    },
    { $set: { readAt: now } },
  );
  return {
    unreadCount: await Notification.countDocuments({
      ...mine,
      readAt: { $exists: false },
    }),
  };
}

async function notify(
  weddingId: string,
  recipientIds: string[],
  notice: {
    type: NotificationType;
    title: string;
    body?: string;
    link?: string;
  },
): Promise<string[]> {
  if (recipientIds.length === 0) return [];
  const { Notification } = await models();
  const created = await Notification.insertMany(
    recipientIds.map((recipientId) => ({ weddingId, recipientId, ...notice })),
  );
  return created.map((doc) => doc._id.toString());
}

// ----------------------------------------------------------------- emails

/**
 * The `EMAIL_SEND` payload (Database Design "jobs"): a task notice made
 * here, or a message another module wrote (invitations; decision 83).
 */
export type EmailPayload =
  | {
      template: "TASK_ASSIGNED";
      to: string;
      data: Record<string, string | null>;
    }
  | {
      template: "MESSAGE";
      to: string;
      subject: string;
      text: string;
      /** Who it's for, shown to Admins if it fails, e.g. a household's name. */
      label?: string;
    };

function render(payload: EmailPayload): Email {
  if (payload.template === "MESSAGE") {
    return { to: payload.to, subject: payload.subject, text: payload.text };
  }
  const data = payload.data;
  // TASK_ASSIGNED, the only template queued so far (decision 78).
  const lines = [
    `Hi ${data.name},`,
    "",
    `${data.assignedBy} assigned you a task in ${data.wedding} on Make My Marriage:`,
    "",
    `  ${data.title}`,
    ...(data.event ? [`  Event: ${data.event}`] : []),
    ...(data.due ? [`  Due: ${data.due}`] : []),
    "",
    `Open it: ${data.link}`,
  ];
  return {
    to: payload.to,
    subject: `New task: ${data.title}`,
    text: lines.join("\n"),
  };
}

/**
 * Sends a queued `EMAIL_SEND` job, within today's email limit (System
 * Design: once reached, the rest wait until tomorrow).
 */
export async function sendEmailJob(job: JobDoc): Promise<void | Deferred> {
  const payload = job.payload as unknown as EmailPayload;
  const wait = await reserveEmailSlot();
  if (wait) return { deferUntil: wait };
  await deliverEmail(render(payload));
}

/** What the runner and the "send now" path can run. */
export const notificationJobHandlers: JobHandlers = {
  EMAIL_SEND: sendEmailJob,
};

/**
 * Queues an email and tries it straight away, so it doesn't wait for the
 * next scheduled run; if that try fails, the runner retries it (decision
 * 78). Never throws: a notice that can't be emailed must not undo the
 * change behind it.
 */
async function queueEmail(
  weddingId: string,
  idempotencyKey: string,
  payload: EmailPayload,
): Promise<void> {
  try {
    const jobId = await enqueueJob({
      type: "EMAIL_SEND",
      weddingId,
      idempotencyKey,
      payload: payload as unknown as Record<string, unknown>,
    });
    if (jobId) await runJobNow(jobId, { handlers: notificationJobHandlers });
  } catch (err) {
    console.error("Couldn't queue an email:", err);
  }
}

// --------------------------------------------------------------- triggers

/**
 * PRD "Notifications": "Task assigned to you — Assignee, in-app + one
 * email". Not sent when people assign tasks to themselves. Never throws.
 */
export async function notifyTaskAssigned(input: {
  weddingId: string;
  weddingTitle: string;
  task: {
    id: string;
    title: string;
    dueDate: string | null;
    eventName: string | null;
  };
  assigneeId: string;
  assignedBy: { userId: string; name: string };
}): Promise<void> {
  if (input.assigneeId === input.assignedBy.userId) return;
  try {
    const link = `/tasks/${input.task.id}`;
    const [noticeId] = await notify(input.weddingId, [input.assigneeId], {
      type: "TASK_ASSIGNED",
      title: `New task: ${input.task.title}`.slice(0, 200),
      body: [
        `From ${input.assignedBy.name}`,
        input.task.eventName,
        input.task.dueDate && `due ${formatDate(input.task.dueDate)}`,
      ]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 1000),
      link,
    });
    const [assignee] = await findUsersByIds([input.assigneeId]);
    if (!assignee || !noticeId) return;
    await queueEmail(
      input.weddingId,
      `TASK_ASSIGNED:${input.assigneeId}:${noticeId}`,
      {
        template: "TASK_ASSIGNED",
        to: assignee.email,
        data: {
          name: assignee.name,
          assignedBy: input.assignedBy.name,
          wedding: input.weddingTitle,
          title: input.task.title,
          event: input.task.eventName,
          due: input.task.dueDate && formatDate(input.task.dueDate, "long"),
          link: `${getPublicEnv().appUrl}${link}`,
        },
      },
    );
  } catch (err) {
    console.error("Couldn't notify the assignee:", err);
  }
}

/**
 * A family member accepted their invite: the Admins hear about it in the
 * bell (Database Design's MEMBER_JOINED). The wedding module passes the
 * Admins, so this module doesn't read memberships. Never throws.
 */
export async function notifyMemberJoined(input: {
  weddingId: string;
  adminIds: string[];
  member: { userId: string; name: string; role: string };
}): Promise<void> {
  try {
    await notify(
      input.weddingId,
      input.adminIds.filter((id) => id !== input.member.userId),
      {
        type: "MEMBER_JOINED",
        title:
          `${input.member.name} joined as ${input.member.role === "ADMIN" ? "an Admin" : "a Manager"}`.slice(
            0,
            200,
          ),
        link: "/settings/members",
      },
    );
  } catch (err) {
    console.error("Couldn't notify the Admins:", err);
  }
}

/**
 * PRD "Notifications": "RSVP received or changed — Admins, in-app". One
 * notice per answer, linking to the household. Never throws.
 */
export async function notifyRsvp(input: {
  weddingId: string;
  adminIds: string[];
  household: { id: string; name: string };
  /** "is coming to Pelli (3 people), not coming to Haldi". */
  summary: string;
  changed: boolean;
}): Promise<void> {
  try {
    await notify(input.weddingId, input.adminIds, {
      type: "RSVP_RECEIVED",
      title:
        `${input.household.name} ${input.changed ? "changed their RSVP" : "answered"}`.slice(
          0,
          200,
        ),
      body: input.summary.slice(0, 1000),
      link: `/guests/${input.household.id}`,
    });
  } catch (err) {
    console.error("Couldn't notify the Admins:", err);
  }
}

/**
 * A job failed for the last time (System Design: "visible to Admins"). The
 * runner's route passes the Admins.
 */
export async function notifyJobFailed(input: {
  weddingId: string;
  adminIds: string[];
  job: { type: string; payload: Record<string, unknown>; lastError?: string };
}): Promise<void> {
  try {
    const to =
      typeof input.job.payload.to === "string"
        ? ` to ${input.job.payload.to}`
        : "";
    await notify(input.weddingId, input.adminIds, {
      type: "JOB_FAILED",
      title:
        input.job.type === "EMAIL_SEND"
          ? `An email${to} couldn't be sent`.slice(0, 200)
          : "A background task failed",
      body: "It was tried 5 times. Check the email settings, or send it again.",
    });
  } catch (err) {
    console.error("Couldn't tell the Admins about a failed job:", err);
  }
}
