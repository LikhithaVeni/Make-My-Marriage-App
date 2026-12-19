// Invitations business logic (System Design "invitations": invitation
// links, email invites and reminders, WhatsApp share links, RSVP). It owns
// no collections: households come from the guests module, the couple from
// the wedding module and events from the events module; emails go through
// the job queue (decisions 82–83). Callers outside this module reach it
// only through index.ts.
import "server-only";

import {
  formatDate,
  formatDayMonth,
  kolkataDateOf,
  todayInKolkata,
} from "@/lib/format";
import type { GuestRsvpStatus } from "@/lib/guest-labels";
import {
  quoted,
  recordActivity,
  recordGuestActivity,
} from "@/modules/activity";
import {
  eventsForGuest,
  type GuestEventView,
  publicEventsOf,
} from "@/modules/events";
import {
  answerRsvp,
  claimReminder,
  claimReminders,
  householdByToken,
  markInvited,
  recordFirstOpen,
  sendTarget,
  sendTargets,
  type SendTarget,
} from "@/modules/guests";
import {
  type EmailPayload,
  notificationJobHandlers,
  notifyRsvp,
} from "@/modules/notifications";
import {
  adminIdsOf,
  getWedding,
  monogramOf,
  weddingBySlug,
  type WeddingView,
} from "@/modules/wedding";
import { emailIsSetUp } from "@/platform/email";
import { AppError } from "@/platform/errors";
import {
  DAILY_EMAIL_LIMIT,
  enqueueJob,
  enqueueJobs,
  type JobDoc,
  type JobHandlers,
  jobSummaryOf,
  type NewJob,
  runJobNow,
} from "@/platform/jobs";
import { getPublicEnv } from "@/platform/public-env";
import type { WeddingContext } from "@/platform/rbac";

import {
  invitationEmail,
  type MessageKind,
  whatsappText,
  whatsappUrl,
} from "./messages";
import type { BulkSendInput, RsvpInput } from "./schemas";

/** A household's invitation (API Design `GET /public/i/{token}`). */
export interface InvitationView {
  household: {
    name: string;
    /** Seats reserved: the household's allowed count. */
    allowedCount: number;
  };
  wedding: {
    title: string;
    brideName: string;
    groomName: string;
    monogram: string;
    tagline: string;
    /** The wedding website's description (PRD: the personal view has it too). */
    description: string | null;
    /** YYYY-MM-DD, India. */
    date: string;
    city: string;
  };
  /** Only the events this household is invited to, earliest first. */
  events: (GuestEventView & {
    /** The household's answer; Pending until it gives one. */
    rsvp: { status: GuestRsvpStatus; count: number | null };
  })[];
  /** The last day answers can change (API Design); null when no cutoff. */
  rsvpEditableUntil: string | null;
  /** False once the cutoff has passed: the answers are read-only. */
  rsvpOpen: boolean;
  /**
   * An organiser of this wedding is looking: the visit isn't recorded as
   * the household opening its link (decision 82).
   */
  preview: boolean;
}

/**
 * Opens a household's invitation, or null for a link that doesn't exist
 * (never says why: the token is the only credential). The first visit
 * by anyone but the wedding's own organisers marks it "Link opened".
 */
export async function openInvitation(
  token: string,
  viewer: { weddingId: string | null } = { weddingId: null },
): Promise<InvitationView | null> {
  const household = await householdByToken(token);
  if (!household) return null;
  const { ctx } = household;
  const preview = viewer.weddingId === ctx.weddingId;

  const [wedding, events] = await Promise.all([
    getWedding(ctx),
    eventsForGuest(ctx, household.invitedEventIds),
    preview || household.firstOpenedAt ? null : recordFirstOpen(ctx),
  ]);
  const answers = new Map(household.rsvp.map((r) => [r.eventId, r]));
  return {
    household: { name: household.name, allowedCount: household.allowedCount },
    wedding: {
      title: wedding.title,
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      monogram: monogramOf(wedding),
      tagline: wedding.tagline,
      description: wedding.description,
      date: wedding.date,
      city: wedding.city,
    },
    events: events.map((event) => {
      const answer = answers.get(event.id);
      return {
        ...event,
        rsvp: answer
          ? { status: answer.status, count: answer.count }
          : { status: "PENDING", count: null },
      };
    }),
    rsvpEditableUntil: wedding.rsvpCutoff,
    rsvpOpen: rsvpIsOpen(wedding.rsvpCutoff),
    preview,
  };
}

/** Answers can change up to and including the cutoff day, in India. */
function rsvpIsOpen(cutoff: string | null, now = new Date()): boolean {
  return cutoff === null || todayInKolkata(now) <= cutoff;
}

const peopleOf = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/**
 * A household answers through its link (API Design `PUT
 * /public/i/{token}/rsvp`; PRD key flow F6): 404 for an unknown link, 409
 * RSVP_CLOSED after the cutoff, 403 EVENT_NOT_INVITED, 400
 * COUNT_EXCEEDS_ALLOWED. Each change notifies the Admins and is logged as
 * the household (decision 87). Returns the invitation as it now stands.
 */
export async function submitRsvp(
  token: string,
  input: RsvpInput,
  now = new Date(),
): Promise<InvitationView | null> {
  const household = await householdByToken(token);
  if (!household) return null;
  const { ctx } = household;
  const wedding = await getWedding(ctx);
  if (!rsvpIsOpen(wedding.rsvpCutoff, now)) {
    throw new AppError(
      "RSVP_CLOSED",
      409,
      `Answers closed on ${formatDate(wedding.rsvpCutoff!, "long")}. Please call the family to change yours.`,
    );
  }
  const { name, changed } = await answerRsvp(
    ctx,
    input.responses.map((r) => ({ ...r, eventId: r.eventId.toLowerCase() })),
    now,
  );
  if (changed.length > 0) {
    const names = new Map(
      (
        await eventsForGuest(
          ctx,
          changed.map((c) => c.eventId),
        )
      ).map((e) => [e.id, e.name]),
    );
    const summary = changed
      .map((c) =>
        c.status === "ATTENDING"
          ? `coming to ${quoted(names.get(c.eventId) ?? "an event")} (${peopleOf(c.count)})`
          : `not coming to ${quoted(names.get(c.eventId) ?? "an event")}`,
      )
      .join(", ");
    const again = changed.some((c) => c.before !== null);
    await Promise.all([
      recordGuestActivity(
        { weddingId: ctx.weddingId, guestId: ctx.guestId, name },
        {
          action: "RSVP",
          entity: { type: "GUEST", id: ctx.guestId, label: name },
          did: `${again ? "changed their answer" : "answered"}: ${summary}`,
        },
      ),
      adminIdsOf(ctx.weddingId).then((adminIds) =>
        notifyRsvp({
          weddingId: ctx.weddingId,
          adminIds,
          household: { id: ctx.guestId, name },
          summary: summary.charAt(0).toUpperCase() + summary.slice(1),
          changed: again,
        }),
      ),
    ]);
  }
  // The organisers' preview rule doesn't apply: the household answered.
  return openInvitation(token, { weddingId: null });
}

// ---------------------------------------------------------------- website

/** The public wedding website (API Design `GET /public/w/{slug}`). */
export type WebsiteView =
  | {
      published: false;
      /** Only the wedding's name, for the "coming soon" page. */
      title: string;
    }
  | {
      published: true;
      title: string;
      brideName: string;
      groomName: string;
      monogram: string;
      tagline: string;
      description: string | null;
      /** YYYY-MM-DD, India. */
      date: string;
      city: string;
      /** Names and dates, when an Admin lists them; otherwise null. */
      events: { name: string; date: string; coverUrl: string | null }[] | null;
      /**
       * An organiser of this wedding is looking at a site that isn't
       * published yet (decision 85).
       */
      preview: boolean;
    };

/**
 * The website at `/w/<slug>`, or null for an address no wedding has. An
 * unpublished site gives only its title, so it can say "coming soon";
 * the wedding's own organisers see it anyway, marked as a preview.
 */
export async function publicWebsite(
  slug: string,
  viewer: { weddingId: string | null } = { weddingId: null },
): Promise<WebsiteView | null> {
  const wedding = await weddingBySlug(slug);
  if (!wedding) return null;
  const organiser = viewer.weddingId === wedding.id;
  if (!wedding.website.published && !organiser) {
    return { published: false, title: wedding.title };
  }
  const events = wedding.website.showEventsPublicly
    ? await publicEventsOf({ weddingId: wedding.id })
    : null;
  return {
    published: true,
    title: wedding.title,
    brideName: wedding.brideName,
    groomName: wedding.groomName,
    monogram: monogramOf(wedding),
    tagline: wedding.tagline,
    description: wedding.description,
    date: wedding.date,
    city: wedding.city,
    events,
    preview: !wedding.website.published,
  };
}

// ---------------------------------------------------------------- sending

const linkOf = (token: string) => `${getPublicEnv().appUrl}/i/${token}`;

const noEmail = () =>
  new AppError(
    "VALIDATION_FAILED",
    400,
    "This household has no email. Share the invitation on WhatsApp instead.",
    { fields: { email: "No email on record" } },
  );

/** Has an invited event without an answer (PRD: reminders go to Pending). */
const isPending = (target: SendTarget) =>
  target.invitedEventIds.some((id) => !target.answeredEventIds.includes(id));

/** Why a reminder can't go to this household, or null. */
function reminderBlock(target: SendTarget): string | null {
  if (target.inviteStatus === "NOT_SENT") return "Send the invitation first.";
  if (!isPending(target)) return "They've answered every event.";
  return null;
}

/** The email job for one household (an `EMAIL_SEND` with our own words). */
async function emailJob(
  ctx: WeddingContext,
  target: SendTarget & { email: string },
  kind: MessageKind,
  wedding: WeddingView,
  key: string,
): Promise<NewJob> {
  const events = await eventsForGuest(
    { guestId: target.id, weddingId: ctx.weddingId },
    target.invitedEventIds,
  );
  const message = invitationEmail({
    kind,
    household: target.name,
    wedding,
    events,
    link: linkOf(target.token),
  });
  const payload: EmailPayload = {
    template: "MESSAGE",
    to: target.email,
    ...message,
    label: target.name,
  };
  return {
    type: "EMAIL_SEND",
    weddingId: ctx.weddingId,
    idempotencyKey: key,
    payload: { ...payload, guestId: target.id, kind },
  };
}

/** Queues one email and tries it at once; the runner retries a failure. */
async function queueOne(job: NewJob): Promise<void> {
  const jobId = await enqueueJob(job);
  if (jobId) await runJobNow(jobId, { handlers: notificationJobHandlers });
}

/** Pressing Send twice within a minute queues one email. */
const minute = (now: Date) => Math.floor(now.getTime() / 60_000);

/**
 * Emails a household its invitation (API Design `POST
 * /guests/{id}/invite`; Admin, Manager): queued, then status Sent.
 * Sending again re-sends the same link.
 */
export async function sendInvitation(
  ctx: WeddingContext,
  guestId: string,
  now = new Date(),
): Promise<{ queued: true }> {
  const target = await sendTarget(ctx, guestId);
  if (!target.email) throw noEmail();
  const wedding = await getWedding(ctx);
  await queueOne(
    await emailJob(
      ctx,
      { ...target, email: target.email },
      "INVITE",
      wedding,
      `INVITE:${target.id}:${minute(now)}`,
    ),
  );
  await markInvited(ctx, [target.id], "EMAIL", now);
  await recordActivity(ctx, {
    action: "SEND",
    entity: { type: "GUEST", id: target.id, label: target.name },
    did: `emailed the invitation to ${quoted(target.name)}`,
  });
  return { queued: true };
}

/**
 * Emails a reminder (API Design `POST /guests/{id}/remind`; Admin,
 * Manager): only to a household already invited with an event still
 * Pending, and at most once every 3 days, however many press "remind"
 * (409 REMINDER_TOO_SOON with `details.nextAllowedAt`).
 */
export async function sendReminder(
  ctx: WeddingContext,
  guestId: string,
  now = new Date(),
): Promise<{ queued: true }> {
  const target = await sendTarget(ctx, guestId);
  if (!target.email) throw noEmail();
  const block = reminderBlock(target);
  if (block) {
    throw new AppError("VALIDATION_FAILED", 400, block, { fields: {} });
  }
  const next = await claimReminder(ctx, target.id, now);
  if (next) throw tooSoon(next);
  const wedding = await getWedding(ctx);
  await queueOne(
    await emailJob(
      ctx,
      { ...target, email: target.email },
      "REMINDER",
      wedding,
      `REMINDER:${target.id}:${minute(now)}`,
    ),
  );
  await recordActivity(ctx, {
    action: "SEND",
    entity: { type: "GUEST", id: target.id, label: target.name },
    did: `emailed a reminder to ${quoted(target.name)}`,
  });
  return { queued: true };
}

const tooSoon = (next: Date) =>
  new AppError(
    "REMINDER_TOO_SOON",
    409,
    `They were reminded recently. The next reminder can go on ${formatDayMonth(kolkataDateOf(next))}.`,
    { nextAllowedAt: next.toISOString() },
  );

/**
 * A WhatsApp link with the household's invitation or a reminder typed in
 * (API Design `POST /guests/{id}/whatsapp`; Admin, Manager). Invitations
 * mark the household Sent by WhatsApp; reminders keep the 3-day rule. The
 * organiser presses Send in WhatsApp (PRD: no automated WhatsApp).
 */
export async function whatsappInvitation(
  ctx: WeddingContext,
  guestId: string,
  kind: MessageKind,
  now = new Date(),
): Promise<{ url: string }> {
  const target = await sendTarget(ctx, guestId);
  if (kind === "REMINDER") {
    const block = reminderBlock(target);
    if (block) {
      throw new AppError("VALIDATION_FAILED", 400, block, { fields: {} });
    }
    const next = await claimReminder(ctx, target.id, now);
    if (next) throw tooSoon(next);
  }
  const wedding = await getWedding(ctx);
  const url = whatsappUrl(
    target.phone,
    whatsappText({
      kind,
      household: target.name,
      wedding,
      link: linkOf(target.token),
    }),
  );
  if (kind === "INVITE") await markInvited(ctx, [target.id], "WHATSAPP", now);
  await recordActivity(ctx, {
    action: "SEND",
    entity: { type: "GUEST", id: target.id, label: target.name },
    did:
      kind === "INVITE"
        ? `shared the invitation with ${quoted(target.name)} on WhatsApp`
        : `sent a WhatsApp reminder to ${quoted(target.name)}`,
  });
  return { url };
}

export interface BulkSendResult {
  /** The INVITATIONS_BULK job, or null when nobody could be emailed. */
  jobId: string | null;
  /** Households chosen or matching the filter. */
  matched: number;
  /** Emails queued. */
  queued: number;
  /** Matched households with no email: share with them on WhatsApp. */
  withoutEmail: number;
  /** Reminders only: not invited yet, answered everything, or reminded in the last 3 days. */
  skipped: number;
}

/** The `INVITATIONS_BULK` payload (Database Design "jobs"). */
interface BulkPayload {
  kind: MessageKind;
  guestIds: string[];
  userId: string;
}

/**
 * Admins email invitations or reminders to the chosen households or to a
 * filter (API Design `POST /invitations/bulk`). Households without email
 * are counted, not skipped silently (PRD: they belong on the WhatsApp
 * list). The job expands into one email per household, straight away;
 * the daily limit spreads the sending over days.
 */
export async function bulkSend(
  ctx: WeddingContext,
  input: BulkSendInput,
  now = new Date(),
): Promise<BulkSendResult> {
  const matched = await sendTargets(
    ctx,
    input.guestIds
      ? { guestIds: input.guestIds }
      : { query: input.filter ?? {} },
  );
  const withEmail = matched.filter((target) => target.email);
  let chosen = withEmail;
  if (input.type === "REMINDER") {
    const eligible = withEmail.filter((target) => !reminderBlock(target));
    const claimed = new Set(
      await claimReminders(
        ctx,
        eligible.map((target) => target.id),
        now,
      ),
    );
    chosen = eligible.filter((target) => claimed.has(target.id));
  }
  const result: BulkSendResult = {
    jobId: null,
    matched: matched.length,
    queued: chosen.length,
    withoutEmail: matched.length - withEmail.length,
    skipped: withEmail.length - chosen.length,
  };
  if (chosen.length === 0) return result;

  const payload: BulkPayload = {
    kind: input.type,
    guestIds: chosen.map((target) => target.id),
    userId: ctx.userId,
  };
  result.jobId = await enqueueJob({
    type: "INVITATIONS_BULK",
    weddingId: ctx.weddingId,
    payload: payload as unknown as Record<string, unknown>,
  });
  if (input.type === "INVITE") {
    await markInvited(ctx, payload.guestIds, "EMAIL", now);
  }
  await recordActivity(ctx, {
    action: "SEND",
    // The whole guest list: Activity links it to /guests (decision 81).
    entity: { type: "GUEST", id: ctx.weddingId, label: "Guest list" },
    did: `emailed ${input.type === "INVITE" ? "invitations" : "reminders"} to ${chosen.length} ${chosen.length === 1 ? "household" : "households"}`,
  });
  if (result.jobId) {
    await runJobNow(result.jobId, { handlers: invitationJobHandlers });
  }
  return result;
}

/** Expands a bulk send into one queued email per household. */
async function expandBulk(job: JobDoc): Promise<void> {
  const payload = job.payload as unknown as BulkPayload;
  if (!job.weddingId) return;
  const ctx: WeddingContext = {
    userId: payload.userId,
    weddingId: job.weddingId.toString(),
    role: "ADMIN",
  };
  const [wedding, targets] = await Promise.all([
    getWedding(ctx),
    sendTargets(ctx, { guestIds: payload.guestIds }),
  ]);
  const jobs: NewJob[] = [];
  for (const target of targets) {
    // Deleted, or the email removed, since: nothing to send.
    if (!target.email) continue;
    jobs.push(
      await emailJob(
        ctx,
        { ...target, email: target.email },
        payload.kind,
        wedding,
        `${payload.kind}:${target.id}:bulk:${job._id.toString()}`,
      ),
    );
  }
  await enqueueJobs(jobs);
}

/** What the runner and "run now" can run for invitations. */
export const invitationJobHandlers: JobHandlers = {
  INVITATIONS_BULK: expandBulk,
};

export interface EmailQueue {
  /** Waiting to be sent, including those waiting for tomorrow's limit. */
  queued: number;
  /** Sent in the last 24 hours (the window Gmail's limit uses; decision 91). */
  sentToday: number;
  /** Across every wedding: the provider's allowance for any 24 hours. */
  dailyLimit: number;
  failedCount: number;
  /** False when neither Gmail nor Resend is set up: nothing really leaves. */
  emailSetUp: boolean;
  /** The most recent failures, newest first. */
  failed: { label: string; at: string; error: string | null }[];
}

/**
 * The email queue for Admins (API Design `GET /invitations/queue`):
 * queued, sent in the last 24 hours and failed. Failures show the household, not the
 * address.
 */
export async function emailQueue(
  ctx: WeddingContext,
  now = new Date(),
): Promise<EmailQueue> {
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60_000);
  const summary = await jobSummaryOf(ctx.weddingId, "EMAIL_SEND", dayAgo);
  return {
    queued: summary.queued,
    sentToday: summary.doneSince,
    dailyLimit: DAILY_EMAIL_LIMIT,
    failedCount: summary.failedCount,
    emailSetUp: emailIsSetUp(),
    failed: summary.failed.map((job) => ({
      label:
        typeof job.payload.label === "string" ? job.payload.label : "An email",
      at: (job.finishedAt ?? job.createdAt).toISOString(),
      error: job.lastError ?? null,
    })),
  };
}
