import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createActivityIndexes } from "@/modules/activity";
import { createAuthIndexes } from "@/modules/auth";
import { createEventIndexes } from "@/modules/events";
import { createExpenseIndexes } from "@/modules/expenses";
import { createGuestIndexes } from "@/modules/guests";
import { createNotificationIndexes } from "@/modules/notifications";
import { createTaskIndexes } from "@/modules/tasks";
import { createVendorIndexes } from "@/modules/vendors";
import { createWeddingIndexes } from "@/modules/wedding";
import { connectDb } from "@/platform/db";
import { createJobIndexes } from "@/platform/jobs";
import { createRateLimitIndexes } from "@/platform/rate-limit";

import { startTestDb, TEST_DB_URI } from "../helpers/test-db";

// Building every index on a remote cluster takes several seconds.
vi.setConfig({ testTimeout: 60_000 });

// The setup script's index builders (decision 68) against Database Design's
// "Indexes" table, for the collections built so far.

let db: Awaited<ReturnType<typeof startTestDb>> | undefined;

beforeAll(async () => {
  if (!TEST_DB_URI) return;
  db = await startTestDb("indexes");
}, 120_000);

afterAll(async () => {
  await db?.stop();
});

/** Each index as "field:1,field:1" plus "unique" / "ttl". */
async function indexesOf(collection: string) {
  const mongoose = await connectDb();
  const indexes = await mongoose.connection
    .db!.collection(collection)
    .indexes();
  return indexes
    .filter((index) => index.name !== "_id_")
    .map((index) =>
      [
        Object.entries(index.key)
          .map(([field, order]) => `${field}:${order}`)
          .join(","),
        index.unique ? "unique" : "",
        index.expireAfterSeconds === 0 ? "ttl" : "",
      ]
        .filter(Boolean)
        .join(" "),
    )
    .sort();
}

describe.skipIf(!TEST_DB_URI)("index setup", () => {
  it("builds Database Design's indexes, and can run again", async () => {
    const mongoose = await connectDb();
    for (let run = 0; run < 2; run++) {
      await createAuthIndexes(mongoose);
      await createWeddingIndexes(mongoose);
      await createEventIndexes(mongoose);
      await createTaskIndexes(mongoose);
      await createExpenseIndexes(mongoose);
      await createVendorIndexes(mongoose);
      await createGuestIndexes(mongoose);
      await createActivityIndexes(mongoose);
      await createNotificationIndexes(mongoose);
      await createJobIndexes(mongoose);
      await createRateLimitIndexes(mongoose);
    }

    expect(await indexesOf("users")).toEqual(["email:1 unique"]);
    expect(await indexesOf("sessions")).toEqual(
      ["expiresAt:1 ttl", "idHash:1 unique", "userId:1"].sort(),
    );
    expect(await indexesOf("authTokens")).toEqual(
      ["expiresAt:1 ttl", "tokenHash:1 unique"].sort(),
    );
    expect(await indexesOf("memberships")).toEqual(
      ["userId:1 unique", "weddingId:1,role:1"].sort(),
    );
    expect(await indexesOf("invites")).toEqual(
      ["tokenHash:1 unique", "weddingId:1,status:1"].sort(),
    );
    expect(await indexesOf("weddings")).toEqual(["slug:1 unique"]);
    expect(await indexesOf("notifications")).toEqual([
      "recipientId:1,readAt:1,_id:-1",
    ]);
    expect(await indexesOf("jobs")).toEqual(
      ["finishedAt:1", "idempotencyKey:1 unique", "status:1,runAfter:1"].sort(),
    );
    expect(await indexesOf("counters")).toEqual(["expiresAt:1 ttl"]);
    expect(await indexesOf("activityLog")).toEqual(
      [
        "weddingId:1,_id:-1",
        "weddingId:1,entity.type:1,_id:-1",
        "weddingId:1,actor.id:1,_id:-1",
      ].sort(),
    );
    expect(await indexesOf("guests")).toEqual(
      [
        "_fts:text,_ftsx:1",
        "token:1 unique",
        "weddingId:1,invitedEventIds:1",
        "weddingId:1,inviteStatus:1",
        "weddingId:1,phone:1 unique",
        "weddingId:1,side:1,name:1",
      ].sort(),
    );
    expect(await indexesOf("vendors")).toEqual(
      ["weddingId:1,serviceType:1", "weddingId:1,weddingDayContact:1"].sort(),
    );
    expect(await indexesOf("expenses")).toEqual(
      [
        "weddingId:1,eventId:1,date:-1",
        "weddingId:1,status:1,dueDate:1",
        "weddingId:1,vendorId:1",
      ].sort(),
    );
    expect(await indexesOf("tasks")).toEqual(
      [
        "weddingId:1,assigneeId:1,status:1",
        "weddingId:1,dueDate:1",
        "weddingId:1,eventId:1,status:1",
      ].sort(),
    );
    expect(await indexesOf("events")).toEqual(
      ["uploadToken:1 unique", "weddingId:1,startAt:1"].sort(),
    );
    expect(await indexesOf("rateLimits")).toEqual(
      ["key:1 unique", "windowEndsAt:1 ttl"].sort(),
    );
  });
});
