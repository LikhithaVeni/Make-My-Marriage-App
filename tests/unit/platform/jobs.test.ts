import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { connectDb } from "@/platform/db";
import {
  enqueueJob,
  jobModels,
  MAX_ATTEMPTS,
  reserveEmailSlot,
  runJobNow,
  runJobs,
} from "@/platform/jobs";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// System Design "Background jobs, email queue and notifications", "Runner
// rules"; Database Design "jobs", "counters"; decision 78.

vi.setConfig({ testTimeout: 60_000 });

let db: Awaited<ReturnType<typeof startTestDb>> | undefined;

beforeAll(async () => {
  if (!TEST_DB_URI) return;
  db = await startTestDb("jobs");
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

async function jobs() {
  return jobModels(await connectDb()).Job;
}

const T0 = new Date("2027-11-15T06:00:00Z");

describe.skipIf(!TEST_DB_URI)("job queue", () => {
  it("queues once per idempotency key", async () => {
    const key = `TEST:once:${Date.now()}`;
    const first = await enqueueJob({
      type: "EMAIL_SEND",
      payload: { n: 1 },
      idempotencyKey: key,
    });
    const again = await enqueueJob({
      type: "EMAIL_SEND",
      payload: { n: 2 },
      idempotencyKey: key,
    });
    expect(first).toMatch(/^[0-9a-f]{24}$/);
    expect(again).toBeNull();
    expect(await (await jobs()).countDocuments({ idempotencyKey: key })).toBe(
      1,
    );
  });

  it("runs due jobs, retries with backoff, then fails for good and tells someone", async () => {
    const Job = await jobs();
    await Job.deleteMany({});
    const done = await enqueueJob({
      type: "EMAIL_SEND",
      payload: { ok: true },
      runAfter: T0,
    });
    const flaky = await enqueueJob({
      type: "EMAIL_SEND",
      payload: { ok: false },
      runAfter: T0,
    });
    await enqueueJob({
      type: "EMAIL_SEND",
      payload: { ok: true },
      runAfter: new Date(T0.getTime() + 60 * 60_000),
    }); // not due yet

    let clock = T0;
    const failed: string[] = [];
    const options = {
      now: () => clock,
      handlers: {
        EMAIL_SEND: async (job: { payload: Record<string, unknown> }) => {
          if (!job.payload.ok) throw new Error("Gmail said no");
        },
      },
      onFailed: async (job: { _id: { toString(): string } }) => {
        failed.push(job._id.toString());
      },
    };

    expect(await runJobs(options)).toEqual({
      processed: 1,
      failed: 0,
      remaining: 2,
    });
    expect((await Job.findById(done))!.status).toBe("DONE");
    let job = (await Job.findById(flaky))!;
    expect(job).toMatchObject({
      status: "QUEUED",
      attempts: 1,
      lastError: "Gmail said no",
    });
    // System Design: retry after 1, 5, then 30 minutes.
    expect(job.runAfter.getTime() - T0.getTime()).toBe(60_000);

    for (const wait of [5, 30, 30]) {
      clock = new Date(job.runAfter.getTime());
      await runJobs(options);
      const next = (await Job.findById(flaky))!;
      expect(next.runAfter.getTime() - clock.getTime()).toBe(wait * 60_000);
      job = next;
    }
    clock = new Date(job.runAfter.getTime());
    expect(await runJobs(options)).toMatchObject({ failed: 1 });
    job = (await Job.findById(flaky))!;
    expect(job).toMatchObject({ status: "FAILED", attempts: MAX_ATTEMPTS });
    expect(failed).toEqual([flaky]);
  });

  it("waits for tomorrow without using an attempt, and picks up crashed runs", async () => {
    const Job = await jobs();
    await Job.deleteMany({});
    const id = await enqueueJob({
      type: "EMAIL_SEND",
      payload: {},
      runAfter: T0,
    });
    const tomorrow = new Date("2027-11-16T00:05:00+05:30");
    await runJobs({
      now: () => T0,
      handlers: { EMAIL_SEND: async () => ({ deferUntil: tomorrow }) },
    });
    expect(await Job.findById(id)).toMatchObject({
      status: "QUEUED",
      attempts: 0,
      runAfter: tomorrow,
    });

    // A run that crashed leaves the job RUNNING with a lock; once the lock
    // has passed, the next run takes it.
    await Job.updateOne(
      { _id: id },
      {
        status: "RUNNING",
        lockedUntil: new Date(T0.getTime() - 1),
        attempts: 1,
      },
    );
    const result = await runJobs({
      now: () => T0,
      handlers: { EMAIL_SEND: async () => undefined },
    });
    expect(result.processed).toBe(1);
    expect((await Job.findById(id))!.status).toBe("DONE");
  });

  it("runs one job straight away, leaving others for the runner", async () => {
    const Job = await jobs();
    const mine = await enqueueJob({ type: "EMAIL_SEND", payload: { me: 1 } });
    const other = await enqueueJob({ type: "EMAIL_SEND", payload: { me: 0 } });
    const seen: unknown[] = [];
    await runJobNow(mine!, {
      handlers: {
        EMAIL_SEND: async (job) => {
          seen.push(job.payload.me);
        },
      },
    });
    expect(seen).toEqual([1]);
    expect((await Job.findById(mine))!.status).toBe("DONE");
    expect((await Job.findById(other))!.status).toBe("QUEUED");
    // Running it again does nothing: it's no longer queued.
    await runJobNow(mine!, {
      handlers: {
        EMAIL_SEND: async () => {
          seen.push("again");
        },
      },
    });
    expect(seen).toEqual([1]);
  });

  it("counts emails over any 24 hours, not per calendar day (decision 91)", async () => {
    const at = (iso: string) => new Date(iso);
    // Two around 11 PM India time (both in the 17:00 UTC hour) use up a
    // limit of 2.
    expect(
      await reserveEmailSlot(at("2027-11-20T23:00:00+05:30"), 2),
    ).toBeNull();
    expect(
      await reserveEmailSlot(at("2027-11-20T23:20:00+05:30"), 2),
    ).toBeNull();
    // Just after midnight is a new day, but not a new 24 hours: it waits
    // until that hour (from 10:30 PM) has left the 25-hour window, plus a
    // minute.
    expect(await reserveEmailSlot(at("2027-11-21T00:05:00+05:30"), 2)).toEqual(
      at("2027-11-21T23:31:00+05:30"),
    );
    // Still full almost a day later.
    expect(
      await reserveEmailSlot(at("2027-11-21T22:59:00+05:30"), 2),
    ).not.toBeNull();
    // Once that hour has left the window, sending opens again.
    expect(
      await reserveEmailSlot(at("2027-11-21T23:31:00+05:30"), 2),
    ).toBeNull();
  });
});
