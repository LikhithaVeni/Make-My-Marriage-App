// Guests business logic: households with their side, allowed count and
// invited events; search, filters and paging; adding many households to an
// event; stats for the dashboard and headcounts (PRD "Guests, invitations
// and RSVP", key flow F5; API Design "Guests"); Excel export. Import is in
// import.ts; invitations and RSVP arrive later. Callers outside this module reach it only through
// index.ts.
import "server-only";

import { randomBytes } from "node:crypto";

import { type QueryFilter, Types } from "mongoose";

import { compareKeys, decodeCursor, pageOf, type SortKey } from "@/lib/cursor";
import {
  type GuestRsvpStatus,
  INVITE_STATUS_LABELS,
  RSVP_LABELS,
  SIDE_LABELS,
} from "@/lib/guest-labels";
import { changesOf, quoted, recordActivity } from "@/modules/activity";
import { eventNamesOf, type EventLinks } from "@/modules/events";
import { connectDb } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { getPublicEnv } from "@/platform/public-env";
import type { GuestContext, WeddingContext } from "@/platform/rbac";

import {
  type GuestDoc,
  guestModels,
  type InviteStatus,
  type Side,
} from "./model";
import type {
  BulkEventsInput,
  CreateGuestInput,
  GuestFilter,
  GuestQuery,
  GuestSort,
  UpdateGuestInput,
} from "./schemas";
import { writeXlsx } from "./sheet";

/** A household as the API returns it. */
export interface GuestView {
  id: string;
  name: string;
  /** E.164, e.g. "+919876543210". */
  phone: string;
  email: string | null;
  side: Side;
  allowedCount: number;
  invitedEvents: { id: string; name: string }[];
  /** One entry per invited event; Pending until the household answers. */
  rsvp: {
    eventId: string;
    eventName: string;
    status: GuestRsvpStatus;
    /** People coming; null while Pending. */
    count: number | null;
    respondedAt: string | null;
  }[];
  notes: string | null;
  inviteStatus: InviteStatus;
  /** The household's invitation page (PRD: `/i/<token>`). */
  inviteUrl: string;
  sentAt: string | null;
  /** How the invitation went out so far. */
  sentVia: ("EMAIL" | "WHATSAPP")[];
  lastReminderAt: string | null;
  firstOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GuestPage {
  guests: GuestView[];
  nextCursor: string | null;
  limit: number;
}

/** A wedding has up to 1,500 households (PRD); this leaves headroom. */
const MAX_GUESTS = 3000;

async function models() {
  return guestModels(await connectDb());
}

const notFound = () =>
  new AppError("NOT_FOUND", 404, "This household doesn't exist.");

const validationFailed = (fields: Record<string, string>) =>
  new AppError("VALIDATION_FAILED", 400, "Some fields are invalid.", {
    fields,
  });

const phoneExists = (guestId: string) =>
  new AppError(
    "PHONE_EXISTS",
    409,
    "A household with this phone number is already on the list.",
    { guestId },
  );

const DUPLICATE_KEY = 11000;

function isObjectId(id: string): boolean {
  return /^[0-9a-f]{24}$/i.test(id);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 32 random bytes, base64url (Database Design "Tokens"). */
function newToken(): string {
  return randomBytes(32).toString("base64url");
}

type EventNames = ReadonlyMap<string, string>;

async function eventsOf(ctx: WeddingContext): Promise<EventNames> {
  const events = await eventNamesOf(ctx);
  return new Map(events.map((event) => [event.id, event.name]));
}

function toView(guest: GuestDoc, events: EventNames): GuestView {
  const invited = guest.invitedEventIds
    .map((id) => id.toString())
    .filter((id) => events.has(id))
    .map((id) => ({ id, name: events.get(id)! }));
  const answers = new Map(guest.rsvp.map((r) => [r.eventId.toString(), r]));
  return {
    id: guest._id.toString(),
    name: guest.name,
    phone: guest.phone,
    email: guest.email ?? null,
    side: guest.side,
    allowedCount: guest.allowedCount,
    invitedEvents: invited,
    rsvp: invited.map((event) => {
      const answer = answers.get(event.id);
      return {
        eventId: event.id,
        eventName: event.name,
        status: answer?.status ?? "PENDING",
        count: answer ? answer.count : null,
        respondedAt: answer ? answer.respondedAt.toISOString() : null,
      };
    }),
    notes: guest.notes ?? null,
    inviteStatus: guest.inviteStatus,
    inviteUrl: `${getPublicEnv().appUrl}/i/${guest.token}`,
    sentAt: guest.sentAt?.toISOString() ?? null,
    sentVia: [...(guest.sentVia ?? [])],
    lastReminderAt: guest.lastReminderAt?.toISOString() ?? null,
    firstOpenedAt: guest.firstOpenedAt?.toISOString() ?? null,
    createdAt: guest.createdAt.toISOString(),
    updatedAt: guest.updatedAt.toISOString(),
  };
}

/** Every chosen event must be this wedding's. */
function checkEvents(ids: readonly string[], events: EventNames): void {
  if (ids.some((id) => !events.has(id))) {
    throw validationFailed({
      invitedEventIds: "Choose events from this wedding",
    });
  }
}

function sortKey(guest: GuestDoc, sort: GuestSort): SortKey {
  const id = guest._id.toString();
  if (sort === "-updatedAt") return [-guest.updatedAt.getTime(), id];
  return [guest.name.toLocaleLowerCase("en-IN"), id];
}

/** The list's filters as a query on this wedding's households. */
function filterOf(
  ctx: WeddingContext,
  query: Omit<GuestQuery, "limit" | "cursor">,
): QueryFilter<GuestDoc> {
  const filter: QueryFilter<GuestDoc> = { weddingId: ctx.weddingId };
  if (query.side) filter.side = query.side;
  if (query.inviteStatus) filter.inviteStatus = query.inviteStatus;
  if (query.noEmail) filter.email = { $exists: false };
  if (query.eventId) {
    filter.invitedEventIds = query.eventId;
    if (query.rsvp === "PENDING") {
      filter["rsvp.eventId"] = { $ne: query.eventId };
    } else if (query.rsvp) {
      filter.rsvp = {
        $elemMatch: { eventId: query.eventId, status: query.rsvp },
      };
    }
  }
  if (query.q) {
    const digits = query.q.replace(/\D/g, "");
    filter.$or = [
      { name: { $regex: escapeRegExp(query.q), $options: "i" } },
      ...(digits.length >= 3 ? [{ phone: { $regex: digits } }] : []),
    ];
  }
  return filter;
}

/**
 * The guest list (API Design `GET /guests`): filters `q` (any part of the
 * name, or 3+ digits of the phone), `side`, `eventId`, `rsvp` for that
 * event, `inviteStatus`, `noEmail`; by name or most recently changed;
 * cursor paging.
 */
export async function listGuests(
  ctx: WeddingContext,
  query: GuestQuery,
): Promise<GuestPage> {
  const filter = filterOf(ctx, query);
  const after = query.cursor ? decodeCursor(query.cursor) : null;
  if (query.cursor && !after) {
    throw validationFailed({ cursor: "This page link isn't valid" });
  }

  const { Guest } = await models();
  const [events, guests] = await Promise.all([
    eventsOf(ctx),
    Guest.find(filter).limit(MAX_GUESTS),
  ]);
  const page = pageOf(
    guests.map((guest) => ({ row: guest, key: sortKey(guest, query.sort) })),
    after,
    query.limit,
  );
  return {
    guests: page.rows.map((guest) => toView(guest, events)),
    nextCursor: page.nextCursor,
    limit: query.limit,
  };
}

async function findGuest(ctx: WeddingContext, id: string) {
  if (!isObjectId(id)) throw notFound();
  const { Guest } = await models();
  const guest = await Guest.findOne({ _id: id, weddingId: ctx.weddingId });
  if (!guest) throw notFound();
  return guest;
}

/** One household with its RSVPs and link (API Design `GET /guests/{id}`). */
export async function getGuest(
  ctx: WeddingContext,
  id: string,
): Promise<GuestView> {
  const [guest, events] = await Promise.all([
    findGuest(ctx, id),
    eventsOf(ctx),
  ]);
  return toView(guest, events);
}

/** Throws PHONE_EXISTS when another household of this wedding has the phone. */
async function checkPhoneFree(
  ctx: WeddingContext,
  phone: string,
  exceptId?: string,
): Promise<void> {
  const { Guest } = await models();
  const other = await Guest.findOne(
    {
      weddingId: ctx.weddingId,
      phone,
      ...(exceptId && { _id: { $ne: exceptId } }),
    },
    { _id: 1 },
  );
  if (other) throw phoneExists(other._id.toString());
}

/** A duplicate-key error from the phone index becomes PHONE_EXISTS. */
async function phoneClash(
  ctx: WeddingContext,
  phone: string,
  err: unknown,
): Promise<never> {
  if ((err as { code?: number }).code === DUPLICATE_KEY) {
    const { Guest } = await models();
    const other = await Guest.findOne(
      { weddingId: ctx.weddingId, phone },
      { _id: 1 },
    );
    if (other) throw phoneExists(other._id.toString());
  }
  throw err;
}

const peopleOf = (count: number) =>
  `${count} ${count === 1 ? "person" : "people"}`;

/**
 * Adds a household (PRD key flow F5, step 1; Admin, Manager): its
 * invitation link is created now, status Not sent. A phone already on the
 * list is refused with the other household's id (API Design).
 */
export async function createGuest(
  ctx: WeddingContext,
  input: CreateGuestInput,
): Promise<GuestView> {
  const events = await eventsOf(ctx);
  checkEvents(input.invitedEventIds, events);
  await checkPhoneFree(ctx, input.phone);

  const { Guest } = await models();
  const guest = await Guest.create({
    weddingId: ctx.weddingId,
    name: input.name,
    phone: input.phone,
    ...(input.email && { email: input.email }),
    side: input.side,
    allowedCount: input.allowedCount,
    invitedEventIds: input.invitedEventIds,
    ...(input.notes && { notes: input.notes }),
    token: newToken(),
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  }).catch((err) => phoneClash(ctx, input.phone, err));

  await recordActivity(ctx, {
    action: "CREATE",
    entity: { type: "GUEST", id: guest._id.toString(), label: guest.name },
    did: `added the household ${quoted(guest.name)} (${SIDE_LABELS[guest.side]}, ${peopleOf(guest.allowedCount)})`,
  });
  return toView(guest, events);
}

/**
 * Edits a household (API Design `PATCH /guests/{id}`; Admin, Manager). Only
 * the fields sent are written; "" clears the email or notes. Taking an
 * event off also removes the household's answer for it. The allowed count
 * can't drop below people already confirmed for an event.
 */
export async function updateGuest(
  ctx: WeddingContext,
  id: string,
  input: UpdateGuestInput,
): Promise<GuestView> {
  const [current, events] = await Promise.all([
    findGuest(ctx, id),
    eventsOf(ctx),
  ]);
  if (input.invitedEventIds) checkEvents(input.invitedEventIds, events);
  if (input.phone && input.phone !== current.phone) {
    await checkPhoneFree(ctx, input.phone, id);
  }

  const invited = input.invitedEventIds ?? current.invitedEventIds.map(String);
  const rsvp = current.rsvp.filter((r) =>
    invited.includes(r.eventId.toString()),
  );
  const allowed = input.allowedCount ?? current.allowedCount;
  const over = rsvp.find((r) => r.count > allowed);
  if (over) {
    throw validationFailed({
      allowedCount: `${peopleOf(over.count)} already said they're coming to ${
        events.get(over.eventId.toString()) ?? "an event"
      }`,
    });
  }

  const set: Record<string, unknown> = { updatedBy: ctx.userId };
  const unset: Record<string, ""> = {};
  for (const field of ["name", "phone", "side", "allowedCount"] as const) {
    if (input[field] !== undefined) set[field] = input[field];
  }
  for (const field of ["email", "notes"] as const) {
    const value = input[field];
    if (value === undefined) continue;
    if (value) set[field] = value;
    else unset[field] = "";
  }
  if (input.invitedEventIds) {
    set.invitedEventIds = input.invitedEventIds;
    set.rsvp = rsvp;
  }

  const { Guest } = await models();
  const updated = await Guest.findOneAndUpdate(
    { _id: current._id, weddingId: ctx.weddingId },
    { $set: set, ...(Object.keys(unset).length && { $unset: unset }) },
    { returnDocument: "after", runValidators: true },
  ).catch((err) => phoneClash(ctx, input.phone ?? current.phone, err));
  if (!updated) throw notFound();

  const eventList = (ids: readonly unknown[]) =>
    ids
      .map((eventId) => events.get(String(eventId)) ?? "")
      .filter(Boolean)
      .sort()
      .join(", ");
  const changes = changesOf(
    {
      name: current.name,
      phone: current.phone,
      email: current.email,
      side: current.side,
      allowedCount: current.allowedCount,
      invitedEvents: eventList(current.invitedEventIds),
      notes: current.notes,
    },
    {
      name: input.name,
      phone: input.phone,
      email: input.email,
      side: input.side,
      allowedCount: input.allowedCount,
      invitedEvents: input.invitedEventIds && eventList(input.invitedEventIds),
      notes: input.notes,
    },
    ["phone", "email", "notes"],
  );
  if (changes.length > 0) {
    await recordActivity(ctx, {
      action: "UPDATE",
      entity: {
        type: "GUEST",
        id: updated._id.toString(),
        label: updated.name,
      },
      did: `edited the household ${quoted(updated.name)}`,
      changes,
    });
  }
  return toView(updated, events);
}

/**
 * Deletes a household (Admin). Their photos will stay with the uploader's
 * name (Database Design "What happens on delete"); none exist yet.
 */
export async function deleteGuest(
  ctx: WeddingContext,
  id: string,
): Promise<void> {
  const guest = await findGuest(ctx, id);
  const { Guest } = await models();
  await Guest.deleteOne({ _id: guest._id, weddingId: ctx.weddingId });
  await recordActivity(ctx, {
    action: "DELETE",
    entity: { type: "GUEST", id: guest._id.toString(), label: guest.name },
    did: `deleted the household ${quoted(guest.name)}`,
  });
}

/**
 * Adds many households to events, or takes them off (API Design `POST
 * /guests/bulk-events`; Admin, Manager). A household keeps at least one
 * event, so one that would be left with none is skipped and counted
 * (decision 80). Answers for removed events go too.
 */
export async function bulkEvents(
  ctx: WeddingContext,
  input: BulkEventsInput,
): Promise<{ updated: number; skipped: number }> {
  const events = await eventsOf(ctx);
  checkEvents([...input.add, ...input.remove], events);
  const { Guest } = await models();
  const mine = { _id: { $in: input.guestIds }, weddingId: ctx.weddingId };
  const changed = new Set<string>();

  if (input.add.length > 0) {
    const before = await Guest.find(
      { ...mine, invitedEventIds: { $not: { $all: input.add } } },
      { _id: 1 },
    );
    before.forEach((guest) => changed.add(guest._id.toString()));
    await Guest.updateMany(mine, {
      $addToSet: { invitedEventIds: { $each: input.add } },
      $set: { updatedBy: ctx.userId },
    });
  }
  let skipped = 0;
  if (input.remove.length > 0) {
    const affected = { ...mine, invitedEventIds: { $in: input.remove } };
    // Keeps at least one event that isn't being removed.
    const keepsOne = {
      ...affected,
      invitedEventIds: {
        $in: input.remove,
        $elemMatch: { $nin: input.remove },
      },
    };
    const [all, ok] = await Promise.all([
      Guest.find(affected, { _id: 1 }),
      Guest.find(keepsOne, { _id: 1 }),
    ]);
    skipped = all.length - ok.length;
    ok.forEach((guest) => changed.add(guest._id.toString()));
    await Guest.updateMany(keepsOne, {
      $pull: {
        invitedEventIds: { $in: input.remove },
        rsvp: { eventId: { $in: input.remove } },
      },
      $set: { updatedBy: ctx.userId },
    });
  }

  // One line per event in the activity log, not one per household.
  for (const [ids, verb] of [
    [input.add, "invited"],
    [input.remove, "took off"],
  ] as const) {
    for (const eventId of ids) {
      if (changed.size === 0) break;
      const name = events.get(eventId)!;
      await recordActivity(ctx, {
        action: "UPDATE",
        entity: { type: "EVENT", id: eventId, label: name },
        did:
          verb === "invited"
            ? `invited ${changed.size} ${changed.size === 1 ? "household" : "households"} to ${quoted(name)}`
            : `took ${changed.size} ${changed.size === 1 ? "household" : "households"} off ${quoted(name)}`,
      });
    }
  }
  return { updated: changed.size, skipped };
}

/**
 * A new invitation link for a household whose link was forwarded (PRD;
 * Admin). The old link stops working at once.
 */
export async function regenerateToken(
  ctx: WeddingContext,
  id: string,
): Promise<GuestView> {
  const guest = await findGuest(ctx, id);
  const { Guest } = await models();
  const updated = await Guest.findOneAndUpdate(
    { _id: guest._id, weddingId: ctx.weddingId },
    { $set: { token: newToken(), updatedBy: ctx.userId } },
    { returnDocument: "after" },
  );
  if (!updated) throw notFound();
  await recordActivity(ctx, {
    action: "UPDATE",
    entity: { type: "GUEST", id: guest._id.toString(), label: guest.name },
    did: `made a new invitation link for ${quoted(guest.name)}`,
  });
  return toView(updated, await eventsOf(ctx));
}

/**
 * The guest list as Excel (API Design `GET /guests/export?format=xlsx`;
 * PRD "Guest list: Excel export with filters applied"; Admin, Manager).
 * The first columns match the import's, so the file imports back; then one
 * column per event with each household's answer (decision 81).
 */
export async function exportGuests(
  ctx: WeddingContext,
  query: Omit<GuestQuery, "limit" | "cursor">,
): Promise<Uint8Array> {
  const { Guest } = await models();
  const [eventList, guests] = await Promise.all([
    eventNamesOf(ctx),
    Guest.find(filterOf(ctx, query)).limit(MAX_GUESTS),
  ]);
  const names = new Map(eventList.map((event) => [event.id, event.name]));
  const sorted = guests
    .map((guest) => ({ guest, key: sortKey(guest, query.sort) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map(({ guest }) => guest);

  const rows = sorted.map((guest) => {
    const invited = guest.invitedEventIds.map(String);
    const answers = new Map(guest.rsvp.map((r) => [r.eventId.toString(), r]));
    return [
      guest.name,
      guest.phone,
      guest.email ?? "",
      SIDE_LABELS[guest.side],
      guest.allowedCount,
      invited
        .map((id) => names.get(id))
        .filter(Boolean)
        .join(", "),
      INVITE_STATUS_LABELS[guest.inviteStatus],
      guest.notes ?? "",
      ...eventList.map((event) => {
        if (!invited.includes(event.id)) return "";
        const answer = answers.get(event.id);
        if (!answer) return RSVP_LABELS.PENDING;
        return answer.status === "ATTENDING"
          ? `${RSVP_LABELS.ATTENDING} (${answer.count})`
          : RSVP_LABELS.NOT_ATTENDING;
      }),
    ];
  });
  return writeXlsx(
    "Guests",
    [
      { header: "Name", width: 32 },
      { header: "Phone", width: 16 },
      { header: "Email", width: 28 },
      { header: "Side", width: 14 },
      { header: "People", width: 8 },
      { header: "Events", width: 32 },
      { header: "Invitation", width: 12 },
      { header: "Notes", width: 32 },
      ...eventList.map((event) => ({ header: event.name, width: 16 })),
    ],
    rows,
  );
}

/** What a household's own invitation page shows of it (PRD "Invitation page"). */
export interface InvitedHousehold {
  ctx: GuestContext;
  name: string;
  allowedCount: number;
  invitedEventIds: string[];
  /** The household's answers so far; events without one are Pending. */
  rsvp: {
    eventId: string;
    status: "ATTENDING" | "NOT_ATTENDING";
    count: number;
  }[];
  firstOpenedAt: string | null;
}

/** Tokens are 32 random bytes in base64url: 43 characters. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/**
 * The household a link belongs to, or null for an unknown, replaced or
 * malformed link (System Design: the token lookup gives `{ guestId,
 * weddingId }`). The token is the household's only way in.
 */
export async function householdByToken(
  token: string,
): Promise<InvitedHousehold | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const { Guest } = await models();
  const guest = await Guest.findOne(
    { token },
    {
      weddingId: 1,
      name: 1,
      allowedCount: 1,
      invitedEventIds: 1,
      rsvp: 1,
      firstOpenedAt: 1,
    },
  );
  if (!guest) return null;
  return {
    ctx: {
      guestId: guest._id.toString(),
      weddingId: guest.weddingId.toString(),
    },
    name: guest.name,
    allowedCount: guest.allowedCount,
    invitedEventIds: guest.invitedEventIds.map(String),
    rsvp: guest.rsvp.map((r) => ({
      eventId: r.eventId.toString(),
      status: r.status,
      count: r.count,
    })),
    firstOpenedAt: guest.firstOpenedAt?.toISOString() ?? null,
  };
}

/**
 * The household opened its link for the first time: status becomes "Link
 * opened" (PRD "Invitation status"). Later opens change nothing; returns
 * whether this was the first.
 */
export async function recordFirstOpen(
  ctx: GuestContext,
  now = new Date(),
): Promise<boolean> {
  const { Guest } = await models();
  const result = await Guest.updateOne(
    {
      _id: ctx.guestId,
      weddingId: ctx.weddingId,
      firstOpenedAt: { $exists: false },
    },
    { $set: { firstOpenedAt: now, inviteStatus: "OPENED" } },
    // Not an organiser's change, so updatedAt keeps the last real edit.
    { timestamps: false },
  );
  return result.modifiedCount === 1;
}

/** A household as the invitations module needs it to send (decision 83). */
export interface SendTarget {
  id: string;
  name: string;
  /** E.164. */
  phone: string;
  email: string | null;
  token: string;
  invitedEventIds: string[];
  /** Events the household has answered (Attending or Not attending). */
  answeredEventIds: string[];
  inviteStatus: InviteStatus;
  lastReminderAt: Date | null;
}

/** PRD: at most one reminder every 3 days per household. */
export const REMINDER_GAP_MS = 3 * 24 * 60 * 60_000;

function toTarget(guest: GuestDoc): SendTarget {
  return {
    id: guest._id.toString(),
    name: guest.name,
    phone: guest.phone,
    email: guest.email ?? null,
    token: guest.token,
    invitedEventIds: guest.invitedEventIds.map(String),
    answeredEventIds: guest.rsvp.map((r) => r.eventId.toString()),
    inviteStatus: guest.inviteStatus,
    lastReminderAt: guest.lastReminderAt ?? null,
  };
}

/**
 * Households to send to: chosen ones, or everyone matching the list's
 * filters (API Design `POST /invitations/bulk`), sorted by name.
 */
export async function sendTargets(
  ctx: WeddingContext,
  selection: { guestIds: readonly string[] } | { query: GuestFilter },
): Promise<SendTarget[]> {
  const { Guest } = await models();
  const filter =
    "guestIds" in selection
      ? {
          weddingId: ctx.weddingId,
          _id: { $in: selection.guestIds.filter(isObjectId) },
        }
      : filterOf(ctx, { ...selection.query, sort: "name" });
  const guests = await Guest.find(filter).limit(MAX_GUESTS);
  return guests
    .map(toTarget)
    .sort((a, b) =>
      a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }),
    );
}

/** One household to send to, or 404. */
export async function sendTarget(
  ctx: WeddingContext,
  id: string,
): Promise<SendTarget> {
  return toTarget(await findGuest(ctx, id));
}

/**
 * Marks households as sent an invitation (PRD "Invitation status": Not
 * sent → Sent; a household that opened its link stays Link opened).
 */
export async function markInvited(
  ctx: WeddingContext,
  ids: readonly string[],
  via: "EMAIL" | "WHATSAPP",
  now = new Date(),
): Promise<void> {
  if (ids.length === 0) return;
  const { Guest } = await models();
  const mine = { weddingId: ctx.weddingId, _id: { $in: [...ids] } };
  await Guest.updateMany(mine, {
    $set: { sentAt: now, updatedBy: ctx.userId },
    $addToSet: { sentVia: via },
  });
  await Guest.updateMany(
    { ...mine, inviteStatus: "NOT_SENT" },
    { $set: { inviteStatus: "SENT" } },
  );
}

/**
 * Takes the household's reminder slot if its last reminder is at least 3
 * days old, in one atomic update, so organisers pressing "remind" together
 * send one (PRD). Returns null when taken, or when the next one is allowed.
 */
export async function claimReminder(
  ctx: WeddingContext,
  id: string,
  now = new Date(),
): Promise<Date | null> {
  const claimed = await claimReminders(ctx, [id], now);
  if (claimed.length === 1) return null;
  const guest = await findGuest(ctx, id);
  return new Date((guest.lastReminderAt ?? now).getTime() + REMINDER_GAP_MS);
}

/** The bulk form of claimReminder: returns the ids whose slot was taken. */
export async function claimReminders(
  ctx: WeddingContext,
  ids: readonly string[],
  now = new Date(),
): Promise<string[]> {
  const valid = ids.filter(isObjectId);
  if (valid.length === 0) return [];
  const { Guest } = await models();
  const due = {
    weddingId: ctx.weddingId,
    _id: { $in: valid },
    $or: [
      { lastReminderAt: { $exists: false } },
      { lastReminderAt: { $lte: new Date(now.getTime() - REMINDER_GAP_MS) } },
    ],
  };
  if (valid.length === 1) {
    const result = await Guest.updateOne(due, {
      $set: { lastReminderAt: now, updatedBy: ctx.userId },
    });
    return result.modifiedCount === 1 ? valid : [];
  }
  const candidates = await Guest.find(due, { _id: 1 });
  const claimed = candidates.map((guest) => guest._id.toString());
  if (claimed.length > 0) {
    await Guest.updateMany(
      { ...due, _id: { $in: claimed } },
      { $set: { lastReminderAt: now, updatedBy: ctx.userId } },
    );
  }
  return claimed;
}

/** One answer a household gives for one event. */
export interface RsvpResponse {
  eventId: string;
  status: "ATTENDING" | "NOT_ATTENDING";
  /** People coming: 1 to the allowed count, or 0 when not attending. */
  count: number;
}

export interface RsvpChange extends RsvpResponse {
  /** What it said before: null while Pending. */
  before: { status: "ATTENDING" | "NOT_ATTENDING"; count: number } | null;
}

/**
 * A household answers for some of its events (API Design `PUT
 * /public/i/{token}/rsvp`; Database Design: `rsvp.count` ≤ `allowedCount`,
 * 0 when Not attending, one entry per invited event). Events not sent keep
 * their answer. Returns the household's name and what actually changed.
 */
export async function answerRsvp(
  ctx: GuestContext,
  responses: readonly RsvpResponse[],
  now = new Date(),
): Promise<{ name: string; changed: RsvpChange[] }> {
  const { Guest } = await models();
  const guest = await Guest.findOne({
    _id: ctx.guestId,
    weddingId: ctx.weddingId,
  });
  if (!guest) throw notFound();
  const invited = new Set(guest.invitedEventIds.map(String));
  if (responses.some((answer) => !invited.has(answer.eventId))) {
    throw new AppError(
      "EVENT_NOT_INVITED",
      403,
      "This invitation doesn't include that event.",
    );
  }
  const over = responses.find((answer) => answer.count > guest.allowedCount);
  if (over) {
    throw new AppError(
      "COUNT_EXCEEDS_ALLOWED",
      400,
      `Your invitation is for ${peopleOf(guest.allowedCount)}.`,
      { allowedCount: guest.allowedCount, eventId: over.eventId },
    );
  }

  const current = new Map(guest.rsvp.map((r) => [r.eventId.toString(), r]));
  const changed: RsvpChange[] = [];
  for (const answer of responses) {
    const count = answer.status === "ATTENDING" ? answer.count : 0;
    const before = current.get(answer.eventId);
    if (before && before.status === answer.status && before.count === count) {
      continue;
    }
    changed.push({
      ...answer,
      count,
      before: before ? { status: before.status, count: before.count } : null,
    });
  }
  if (changed.length === 0) return { name: guest.name, changed };

  // One atomic write: the answered events' entries are replaced, the
  // others kept, so a second tab answering other events isn't undone; and
  // it only applies while those events are still invited.
  const ids = changed.map((answer) => new Types.ObjectId(answer.eventId));
  const entries = changed.map((answer) => ({
    eventId: new Types.ObjectId(answer.eventId),
    status: answer.status,
    count: answer.count,
    respondedAt: now,
  }));
  // Mongoose refuses update pipelines, so this goes through the driver.
  const result = await Guest.collection.updateOne(
    {
      _id: guest._id,
      weddingId: new Types.ObjectId(ctx.weddingId),
      invitedEventIds: { $all: ids },
    },
    [
      {
        $set: {
          rsvp: {
            $concatArrays: [
              {
                $filter: {
                  input: { $ifNull: ["$rsvp", []] },
                  cond: { $not: { $in: ["$$this.eventId", ids] } },
                },
              },
              entries,
            ],
          },
        },
      },
    ],
  );
  if (result.matchedCount === 0) {
    throw new AppError(
      "EVENT_NOT_INVITED",
      403,
      "This invitation doesn't include that event.",
    );
  }
  return { name: guest.name, changed };
}

export interface GuestStats {
  households: number;
  /** Everyone invited: the sum of allowed counts. */
  people: number;
  bySide: Record<Side, { households: number; people: number }>;
  byInviteStatus: Record<InviteStatus, number>;
  noEmail: number;
  /** Per event, in event order. */
  events: {
    eventId: string;
    name: string;
    households: number;
    people: number;
    attending: { households: number; people: number };
    notAttending: number;
    pending: number;
  }[];
}

/**
 * Households and people by side, and RSVP counts per event (API Design
 * `GET /guests/stats`; the dashboard's Totals and RSVP summary).
 */
export async function guestStats(ctx: WeddingContext): Promise<GuestStats> {
  const { Guest } = await models();
  const [eventList, guests] = await Promise.all([
    eventNamesOf(ctx),
    Guest.find(
      { weddingId: ctx.weddingId },
      {
        side: 1,
        allowedCount: 1,
        invitedEventIds: 1,
        rsvp: 1,
        inviteStatus: 1,
        email: 1,
      },
    ).limit(MAX_GUESTS),
  ]);
  const stats: GuestStats = {
    households: guests.length,
    people: 0,
    bySide: {
      BRIDE: { households: 0, people: 0 },
      GROOM: { households: 0, people: 0 },
    },
    byInviteStatus: { NOT_SENT: 0, SENT: 0, OPENED: 0 },
    noEmail: 0,
    events: eventList.map((event) => ({
      eventId: event.id,
      name: event.name,
      households: 0,
      people: 0,
      attending: { households: 0, people: 0 },
      notAttending: 0,
      pending: 0,
    })),
  };
  const byEvent = new Map(stats.events.map((event) => [event.eventId, event]));
  for (const guest of guests) {
    stats.people += guest.allowedCount;
    stats.bySide[guest.side].households++;
    stats.bySide[guest.side].people += guest.allowedCount;
    stats.byInviteStatus[guest.inviteStatus]++;
    if (!guest.email) stats.noEmail++;
    const answers = new Map(guest.rsvp.map((r) => [r.eventId.toString(), r]));
    for (const eventId of guest.invitedEventIds.map(String)) {
      const event = byEvent.get(eventId);
      if (!event) continue;
      event.households++;
      event.people += guest.allowedCount;
      const answer = answers.get(eventId);
      if (!answer) event.pending++;
      else if (answer.status === "ATTENDING") {
        event.attending.households++;
        event.attending.people += answer.count;
      } else event.notAttending++;
    }
  }
  return stats;
}

/**
 * Households and people invited, for the dashboard's Guests tile, and
 * households by invitation status for its Invitations card (decision 84).
 */
export async function guestTotals(ctx: WeddingContext): Promise<{
  households: number;
  people: number;
  invitations: Record<"notSent" | "sent" | "opened" | "noEmail", number>;
}> {
  const { Guest } = await models();
  const is = (status: InviteStatus) => ({
    $sum: { $cond: [{ $eq: ["$inviteStatus", status] }, 1, 0] },
  });
  const [row] = await Guest.aggregate<{
    households: number;
    people: number;
    notSent: number;
    sent: number;
    opened: number;
    noEmail: number;
  }>([
    { $match: { weddingId: new Types.ObjectId(ctx.weddingId) } },
    {
      $group: {
        _id: null,
        households: { $sum: 1 },
        people: { $sum: "$allowedCount" },
        notSent: is("NOT_SENT"),
        sent: is("SENT"),
        opened: is("OPENED"),
        noEmail: {
          $sum: { $cond: [{ $ifNull: ["$email", false] }, 0, 1] },
        },
      },
    },
  ]);
  return {
    households: row?.households ?? 0,
    people: row?.people ?? 0,
    invitations: {
      notSent: row?.notSent ?? 0,
      sent: row?.sent ?? 0,
      opened: row?.opened ?? 0,
      noEmail: row?.noEmail ?? 0,
    },
  };
}

/**
 * The dashboard's RSVP summary (PRD "Households invited, households
 * replied, people attending per event"; decision 87): a household has
 * replied once it has answered every event it's invited to; the rest are
 * pending. Households with no events count in neither.
 */
export async function rsvpSummary(ctx: WeddingContext): Promise<{
  replied: number;
  pending: number;
  byEvent: { eventId: string; name: string; attendingPeople: number }[];
}> {
  const { Guest } = await models();
  const [events, guests] = await Promise.all([
    eventNamesOf(ctx),
    Guest.find(
      { weddingId: ctx.weddingId },
      { invitedEventIds: 1, rsvp: 1 },
    ).limit(MAX_GUESTS),
  ]);
  const attending = new Map(events.map((event) => [event.id, 0]));
  let replied = 0;
  let pending = 0;
  for (const guest of guests) {
    const invited = guest.invitedEventIds
      .map(String)
      .filter((id) => attending.has(id));
    if (invited.length === 0) continue;
    const answered = new Set(guest.rsvp.map((r) => r.eventId.toString()));
    if (invited.every((id) => answered.has(id))) replied++;
    else pending++;
    for (const answer of guest.rsvp) {
      const id = answer.eventId.toString();
      if (answer.status === "ATTENDING" && attending.has(id)) {
        attending.set(id, attending.get(id)! + answer.count);
      }
    }
  }
  return {
    replied,
    pending,
    byEvent: events.map((event) => ({
      eventId: event.id,
      name: event.name,
      attendingPeople: attending.get(event.id) ?? 0,
    })),
  };
}

/** Who is coming to one event, for caterers and venues (decision 88). */
export interface EventAttendance {
  /** Households attending, by name, with how many people each. */
  attending: { id: string; name: string; side: Side; count: number }[];
  notAttending: number;
  /** Households invited that haven't answered for this event. */
  pending: { households: number; upTo: number };
}

/**
 * Every household invited to `eventId`, split by its answer for that event
 * (PRD "Per-event headcount"; System Design: headcounts from the embedded
 * RSVPs). The caller has checked the event belongs to this wedding.
 */
export async function eventAttendance(
  ctx: WeddingContext,
  eventId: string,
): Promise<EventAttendance> {
  const { Guest } = await models();
  const guests = await Guest.find(
    { weddingId: ctx.weddingId, invitedEventIds: eventId },
    { name: 1, side: 1, allowedCount: 1, rsvp: 1 },
  ).limit(MAX_GUESTS);
  const result: EventAttendance = {
    attending: [],
    notAttending: 0,
    pending: { households: 0, upTo: 0 },
  };
  for (const guest of guests) {
    const answer = guest.rsvp.find((r) => r.eventId.toString() === eventId);
    if (!answer) {
      result.pending.households++;
      result.pending.upTo += guest.allowedCount;
    } else if (answer.status === "ATTENDING") {
      result.attending.push({
        id: guest._id.toString(),
        name: guest.name,
        side: guest.side,
        count: answer.count,
      });
    } else {
      result.notAttending++;
    }
  }
  result.attending.sort((a, b) =>
    a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }),
  );
  return result;
}

/**
 * Deleting an event takes it off every household's invitation and removes
 * their answers for it (Database Design "What happens on delete"). Events
 * pass this in, so events doesn't import guests (decision 71). A household
 * may be left with no events; organisers see that on its page.
 */
export const guestEventLinks: EventLinks = {
  async check(ctx, eventId) {
    const { Guest } = await models();
    const guests = await Guest.countDocuments({
      weddingId: ctx.weddingId,
      invitedEventIds: eventId,
    });
    return { willUnlink: { tasks: 0, paidExpenses: 0, photos: 0, guests } };
  },
  async unlink(ctx, eventId, session) {
    const { Guest } = await models();
    await Guest.updateMany(
      { weddingId: ctx.weddingId, invitedEventIds: eventId },
      { $pull: { invitedEventIds: eventId, rsvp: { eventId } } },
      { session },
    );
  },
};
