// Dashboard business logic: builds the dashboard from other modules'
// services (decision 42; API Design `GET /dashboard`). It owns no
// collections. Parts whose feature isn't built yet are `null`, so their
// cards say what they come with (decision 73). Callers outside this module
// reach it only through index.ts.
import "server-only";

import { daysBetween, todayInKolkata } from "@/lib/format";
import { recentActivity } from "@/modules/activity";
import { eventOverview } from "@/modules/events";
import { expenseSummary } from "@/modules/expenses";
import { guestTotals, rsvpSummary } from "@/modules/guests";
import { taskOverview } from "@/modules/tasks";
import { vendorTotals, weddingDayContacts } from "@/modules/vendors";
import { getWedding, organisersOf } from "@/modules/wedding";
import { getPublicEnv } from "@/platform/public-env";
import type { WeddingContext } from "@/platform/rbac";

import { type Dashboard, dashboardSchema, MY_TASKS_LIMIT } from "./schemas";

/** Every card's data in one call, for the signed-in member's wedding. */
export async function getDashboard(
  ctx: WeddingContext,
  now = new Date(),
): Promise<Dashboard> {
  const today = todayInKolkata(now);
  const [
    wedding,
    organisers,
    events,
    tasks,
    expenses,
    vendors,
    contacts,
    activity,
    guests,
    rsvp,
  ] = await Promise.all([
    getWedding(ctx),
    organisersOf(ctx),
    eventOverview(ctx, now),
    taskOverview(ctx, now, MY_TASKS_LIMIT),
    expenseSummary(ctx),
    vendorTotals(ctx),
    weddingDayContacts(ctx),
    recentActivity(ctx, 10),
    guestTotals(ctx),
    rsvpSummary(ctx),
  ]);

  return dashboardSchema.parse({
    today,
    countdown: {
      date: wedding.date,
      daysLeft: daysBetween(today, wedding.date),
      title: wedding.title,
      city: wedding.city,
      // The cover image arrives with photo storage (decision 66).
      coverUrl: null,
    },
    myTasks: tasks.mine,
    myTaskCounts: tasks.mineCounts,
    tasks: tasks.counts,
    upcomingEvents: events.upcoming.map((event) => ({
      ...event,
      live: new Date(event.startAt) <= now,
    })),
    totals: {
      members: organisers.length,
      events: events.count,
      vendors: vendors.total,
      vendorsBooked: vendors.booked,
      vendorsEnquiring: vendors.enquiring,
      households: guests.households,
      people: guests.people,
    },
    website: {
      published: wedding.website.published,
      url: `${getPublicEnv().appUrl}/w/${wedding.slug}`,
    },
    invitations: guests.invitations,
    rsvp,
    // "Spent" is what's Paid; "pending" what's Pending (decision 39).
    money: {
      spentPaise: expenses.paidPaise,
      pendingPaise: expenses.pendingPaise,
      nextDue: expenses.nextDue && {
        description: expenses.nextDue.description,
        dueDate: expenses.nextDue.dueDate,
      },
      pendingPayments: expenses.pendingPayments,
    },
    weddingDayContacts: contacts.slice(0, 4),
    // PRD: the last 10 entries from the activity log.
    recentActivity: activity.map((entry) => ({
      id: entry.id,
      summary: entry.summary,
      actorName: entry.actor.name,
      at: entry.at,
    })),
  } satisfies Dashboard);
}
