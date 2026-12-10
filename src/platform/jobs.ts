import "server-only";

import type { ClientSession, Model, Mongoose, Types } from "mongoose";

import { connectDb } from "@/platform/db";

// The job queue from System Design ("Background jobs, email queue and
// notifications") and Database Design ("jobs", "counters"): slow or
// rate-limited work is written as a job during the request and processed by
// `POST /api/jobs/run`, which a scheduler calls every 5 minutes. A job may
// also be run straight away after it's queued (decision 78).

export const JOB_TYPES = [
  "EMAIL_SEND",
  "INVITATIONS_BULK",
  "UPLOAD_SUMMARY",
  "PHOTO_PURGE",
  "UPLOAD_CLEANUP",
] as const;
export type JobType = (typeof JOB_TYPES)[number];
export type JobStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED";

export interface JobDoc {
  _id: Types.ObjectId;
  weddingId?: Types.ObjectId;
  type: JobType;
  payload: Record<string, unknown>;
  /** Unique when present, so a retried request can't queue it twice. */
  idempotencyKey?: string;
  status: JobStatus;
  runAfter: Date;
  attempts: number;
  lockedUntil?: Date;
  lastError?: string;
  finishedAt?: Date;
  createdAt: Date;
}

interface CounterDoc {
  _id: string;
  value: number;
  expiresAt: Date;
}

/** Database Design: up to 5 attempts, then FAILED and Admins are told. */
export const MAX_ATTEMPTS = 5;
/** System Design: retry after 1, 5, then 30 minutes. */
const BACKOFF_MINUTES = [1, 5, 30, 30, 30];
/** A claimed job is locked for 2 minutes; a crashed run frees it after. */
const LOCK_MS = 2 * 60_000;
/** The runner stops after about 40 seconds; the next call continues. */
const BUDGET_MS = 40_000;
/**
 * Emails in any 24 hours: Gmail allows about 500 for an ordinary account
 * (decisions 64 and 91), so the queue stops a little short and waits.
 */
export const DAILY_EMAIL_LIMIT = 450;

export function jobModels(mongoose: Mongoose): {
  Job: Model<JobDoc>;
  Counter: Model<CounterDoc>;
} {
  const { Schema } = mongoose;
  const { ObjectId, Mixed } = Schema.Types;

  let Job = mongoose.models.Job as Model<JobDoc> | undefined;
  if (!Job) {
    const schema = new Schema<JobDoc>(
      {
        weddingId: { type: ObjectId, ref: "Wedding" },
        type: { type: String, required: true, enum: JOB_TYPES },
        payload: { type: Mixed, required: true, default: {} },
        idempotencyKey: String,
        status: {
          type: String,
          required: true,
          enum: ["QUEUED", "RUNNING", "DONE", "FAILED"],
          default: "QUEUED",
        },
        runAfter: { type: Date, required: true },
        attempts: { type: Number, required: true, default: 0 },
        lockedUntil: Date,
        lastError: { type: String, maxlength: 1000 },
        finishedAt: Date,
      },
      { timestamps: { createdAt: true, updatedAt: false } },
    );
    // Database Design "Indexes": the runner claims the next job; no
    // duplicate emails; finished jobs are removed after 30 days.
    schema.index({ status: 1, runAfter: 1 });
    schema.index(
      { idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $exists: true } },
      },
    );
    schema.index({ finishedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });
    Job = mongoose.model<JobDoc>("Job", schema, "jobs");
  }

  let Counter = mongoose.models.Counter as Model<CounterDoc> | undefined;
  if (!Counter) {
    const schema = new Schema<CounterDoc>({
      _id: { type: String, required: true },
      value: { type: Number, required: true, default: 0 },
      // Database Design: removed 7 days later.
      expiresAt: { type: Date, required: true, expires: 0 },
    });
    Counter = mongoose.model<CounterDoc>("Counter", schema, "counters");
  }

  return { Job, Counter };
}

/** Builds the jobs and counters indexes, for the setup script (decision 68). */
export async function createJobIndexes(mongoose: Mongoose): Promise<void> {
  const { Job, Counter } = jobModels(mongoose);
  await Job.createIndexes();
  await Counter.createIndexes();
}

export interface NewJob {
  type: JobType;
  payload: Record<string, unknown>;
  weddingId?: string;
  idempotencyKey?: string;
  runAfter?: Date;
}

const DUPLICATE_KEY = 11000;

/**
 * Queues a job and returns its id, or null when a job with the same
 * idempotency key already exists (pressing "send" twice queues nothing new).
 */
export async function enqueueJob(
  job: NewJob,
  { session, now = new Date() }: { session?: ClientSession; now?: Date } = {},
): Promise<string | null> {
  const { Job } = jobModels(await connectDb());
  // The unique key index must exist before the insert, or two inserts at
  // once could both succeed (as for wedding addresses).
  if (job.idempotencyKey) await Job.init();
  try {
    const [created] = await Job.create(
      [
        {
          type: job.type,
          payload: job.payload,
          ...(job.weddingId && { weddingId: job.weddingId }),
          ...(job.idempotencyKey && { idempotencyKey: job.idempotencyKey }),
          status: "QUEUED",
          runAfter: job.runAfter ?? now,
          attempts: 0,
        },
      ],
      { session },
    );
    return created!._id.toString();
  } catch (err) {
    if ((err as { code?: unknown }).code === DUPLICATE_KEY) return null;
    throw err;
  }
}

/** What a handler can say besides "done": try again at this time, without
 * using up an attempt (e.g. the daily email limit was reached). */
export interface Deferred {
  deferUntil: Date;
}

export type JobHandler = (job: JobDoc) => Promise<void | Deferred>;
export type JobHandlers = Partial<Record<JobType, JobHandler>>;

export interface RunOptions {
  handlers: JobHandlers;
  /** Called once a job fails for the last time (Admins are told). */
  onFailed?: (job: JobDoc) => Promise<void>;
  now?: () => Date;
  budgetMs?: number;
}

export interface RunResult {
  processed: number;
  failed: number;
  remaining: number;
}

async function finish(
  Job: Model<JobDoc>,
  job: JobDoc,
  outcome: { ok: true } | { deferred: Date } | { error: unknown },
  options: RunOptions,
  at: Date,
): Promise<"done" | "retry" | "failed" | "deferred"> {
  if ("ok" in outcome) {
    await Job.updateOne(
      { _id: job._id },
      {
        $set: { status: "DONE", finishedAt: at },
        $unset: { lockedUntil: "", lastError: "" },
      },
    );
    return "done";
  }
  if ("deferred" in outcome) {
    // Waiting for tomorrow isn't a failed attempt.
    await Job.updateOne(
      { _id: job._id },
      {
        $set: { status: "QUEUED", runAfter: outcome.deferred },
        $inc: { attempts: -1 },
        $unset: { lockedUntil: "" },
      },
    );
    return "deferred";
  }
  const message =
    outcome.error instanceof Error
      ? outcome.error.message
      : String(outcome.error);
  if (job.attempts >= MAX_ATTEMPTS) {
    await Job.updateOne(
      { _id: job._id },
      {
        $set: {
          status: "FAILED",
          finishedAt: at,
          lastError: message.slice(0, 1000),
        },
        $unset: { lockedUntil: "" },
      },
    );
    // A plain copy: spreading a Mongoose document loses its fields.
    const plain = (
      typeof (job as { toObject?: unknown }).toObject === "function"
        ? (job as unknown as { toObject(): JobDoc }).toObject()
        : job
    ) as JobDoc;
    await options.onFailed?.({
      ...plain,
      status: "FAILED",
      lastError: message,
    });
    return "failed";
  }
  const wait = BACKOFF_MINUTES[job.attempts - 1] ?? 30;
  await Job.updateOne(
    { _id: job._id },
    {
      $set: {
        status: "QUEUED",
        runAfter: new Date(at.getTime() + wait * 60_000),
        lastError: message.slice(0, 1000),
      },
      $unset: { lockedUntil: "" },
    },
  );
  return "retry";
}

async function runClaimed(
  Job: Model<JobDoc>,
  job: JobDoc,
  options: RunOptions,
  now: () => Date,
) {
  const handler = options.handlers[job.type];
  if (!handler) {
    return finish(
      Job,
      job,
      { error: new Error(`No handler for ${job.type} jobs`) },
      options,
      now(),
    );
  }
  try {
    const result = await handler(job);
    return finish(
      Job,
      job,
      result && "deferUntil" in result
        ? { deferred: result.deferUntil }
        : { ok: true },
      options,
      now(),
    );
  } catch (error) {
    return finish(Job, job, { error }, options, now());
  }
}

function claimUpdate(at: Date) {
  return {
    $set: { status: "RUNNING", lockedUntil: new Date(at.getTime() + LOCK_MS) },
    $inc: { attempts: 1 },
  };
}

/**
 * The runner (`POST /api/jobs/run`): claims due jobs one at a time, so
 * overlapping runs never process the same job twice, until about 40 seconds
 * have passed. A job whose lock expired is picked up again.
 */
export async function runJobs(options: RunOptions): Promise<RunResult> {
  const now = options.now ?? (() => new Date());
  const budget = options.budgetMs ?? BUDGET_MS;
  const started = Date.now();
  const { Job } = jobModels(await connectDb());
  let processed = 0;
  let failed = 0;

  while (Date.now() - started < budget) {
    const at = now();
    const job = await Job.findOneAndUpdate(
      {
        $or: [
          { status: "QUEUED", runAfter: { $lte: at } },
          { status: "RUNNING", lockedUntil: { $lt: at } },
        ],
      },
      claimUpdate(at),
      { sort: { runAfter: 1 }, returnDocument: "after" },
    );
    if (!job) break;
    const outcome = await runClaimed(Job, job, options, now);
    if (outcome === "done") processed++;
    if (outcome === "failed") failed++;
  }

  const remaining = await Job.countDocuments({
    status: { $in: ["QUEUED", "RUNNING"] },
  });
  return { processed, failed, remaining };
}

/**
 * Runs one just-queued job straight away, if no runner has taken it yet
 * (decision 78). If it fails, it stays queued for the runner to retry.
 */
export async function runJobNow(
  jobId: string,
  options: RunOptions,
): Promise<void> {
  const now = options.now ?? (() => new Date());
  const { Job } = jobModels(await connectDb());
  const at = now();
  const job = await Job.findOneAndUpdate(
    { _id: jobId, status: "QUEUED", runAfter: { $lte: at } },
    claimUpdate(at),
    { returnDocument: "after" },
  );
  if (job) await runClaimed(Job, job, options, now);
}

const HOUR_MS = 60 * 60_000;
/**
 * Gmail counts its limit over a rolling 24 hours (decision 91), so emails
 * are counted in hourly buckets and the last 25 of them are added up: at
 * least a full 24 hours, whatever the minute.
 */
const WINDOW_HOURS = 25;

const hourKey = (hourStart: number) =>
  `email:h:${new Date(hourStart).toISOString().slice(0, 13)}`;

/**
 * Counts one email against the limit for any 24 hours. Returns null when it
 * may be sent, or when to try again: just after the oldest counted hour
 * leaves the window.
 */
export async function reserveEmailSlot(
  now = new Date(),
  limit = DAILY_EMAIL_LIMIT,
): Promise<Date | null> {
  const { Counter } = jobModels(await connectDb());
  const thisHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  const key = hourKey(thisHour);
  await Counter.updateOne(
    { _id: key },
    {
      $inc: { value: 1 },
      $setOnInsert: {
        expiresAt: new Date(now.getTime() + 7 * 24 * HOUR_MS),
      },
    },
    { upsert: true },
  );
  const hours = Array.from(
    { length: WINDOW_HOURS },
    (_, i) => thisHour - i * HOUR_MS,
  );
  // Read after counting this one, so two senders at once can't both slip
  // in over the limit: each sees the other's count.
  const buckets = await Counter.find({ _id: { $in: hours.map(hourKey) } });
  const counts = new Map(buckets.map((b) => [b._id, b.value]));
  const total = buckets.reduce((sum, b) => sum + b.value, 0);
  if (total <= limit) return null;
  await Counter.updateOne({ _id: key }, { $inc: { value: -1 } });
  // The oldest hour with emails in it, among those still counted.
  const oldest = [...hours]
    .reverse()
    .find((hour) => (counts.get(hourKey(hour)) ?? 0) > 0)!;
  return new Date(oldest + WINDOW_HOURS * HOUR_MS + 60_000);
}
/** Jobs that failed for good, for Admins (System Design "Monitoring"). */
export async function failedJobsOf(weddingId: string, limit = 20) {
  const { Job } = jobModels(await connectDb());
  return Job.find({ weddingId, status: "FAILED" })
    .sort({ finishedAt: -1 })
    .limit(limit);
}

/**
 * Queues many jobs in one write (an Admin's bulk send expands into one
 * email per household). Jobs whose idempotency key is already queued are
 * left out; returns how many were added.
 */
export async function enqueueJobs(
  jobs: NewJob[],
  now = new Date(),
): Promise<number> {
  if (jobs.length === 0) return 0;
  const { Job } = jobModels(await connectDb());
  await Job.init();
  const docs = jobs.map((job) => ({
    type: job.type,
    payload: job.payload,
    ...(job.weddingId && { weddingId: job.weddingId }),
    ...(job.idempotencyKey && { idempotencyKey: job.idempotencyKey }),
    status: "QUEUED",
    runAfter: job.runAfter ?? now,
    attempts: 0,
  }));
  try {
    return (await Job.insertMany(docs, { ordered: false })).length;
  } catch (err) {
    const failed = err as {
      insertedDocs?: unknown[];
      writeErrors?: { code?: number; err?: { code?: number } }[];
    };
    const errors = failed.writeErrors ?? [];
    if (
      !failed.insertedDocs ||
      errors.some((e) => (e.code ?? e.err?.code) !== DUPLICATE_KEY)
    ) {
      throw err;
    }
    return failed.insertedDocs.length;
  }
}

/**
 * A wedding's jobs of one type: waiting, done since `since`, and failed
 * for good with the most recent first (API Design `GET /invitations/queue`).
 */
export async function jobSummaryOf(
  weddingId: string,
  type: JobType,
  since: Date,
  failedLimit = 20,
): Promise<{
  queued: number;
  doneSince: number;
  failed: JobDoc[];
  failedCount: number;
}> {
  const { Job } = jobModels(await connectDb());
  const [queued, doneSince, failedCount, failed] = await Promise.all([
    Job.countDocuments({
      weddingId,
      type,
      status: { $in: ["QUEUED", "RUNNING"] },
    }),
    Job.countDocuments({
      weddingId,
      type,
      status: "DONE",
      finishedAt: { $gte: since },
    }),
    Job.countDocuments({ weddingId, type, status: "FAILED" }),
    Job.find({ weddingId, type, status: "FAILED" })
      .sort({ finishedAt: -1 })
      .limit(failedLimit),
  ]);
  return { queued, doneSince, failed, failedCount };
}
