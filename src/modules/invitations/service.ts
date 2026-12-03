// Invitations business logic (System Design "invitations": invitation
// links, email invites and reminders, WhatsApp share links, RSVP). It owns
// no collections: households come from the guests module, the couple from
// the wedding module and events from the events module. This step (I1) is
// the household's invitation page; sending comes next. Callers outside
// this module reach it only through index.ts.
import "server-only";

import { eventsForGuest, type GuestEventView } from "@/modules/events";
import { householdByToken, recordFirstOpen } from "@/modules/guests";
import { getWedding, monogramOf } from "@/modules/wedding";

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
    /** YYYY-MM-DD, India. */
    date: string;
    city: string;
  };
  /** Only the events this household is invited to, earliest first. */
  events: GuestEventView[];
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
  return {
    household: { name: household.name, allowedCount: household.allowedCount },
    wedding: {
      title: wedding.title,
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      monogram: monogramOf(wedding),
      tagline: wedding.tagline,
      date: wedding.date,
      city: wedding.city,
    },
    events,
    preview,
  };
}
