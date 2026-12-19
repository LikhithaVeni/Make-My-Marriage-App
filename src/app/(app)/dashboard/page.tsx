import { redirect } from "next/navigation";
import { connection } from "next/server";

import { GalleryCard } from "@/components/dashboard/GalleryCard";
import { InvitationsCard } from "@/components/dashboard/InvitationsCard";
import { RsvpSummaryCard } from "@/components/dashboard/RsvpSummaryCard";
import { WebsiteCard } from "@/components/dashboard/WebsiteCard";
import { CountdownCard } from "@/components/dashboard/CountdownCard";
import { MyTasksCard } from "@/components/dashboard/MyTasksCard";
import { PendingPaymentsCard } from "@/components/dashboard/PendingPaymentsCard";
import { RecentActivityCard } from "@/components/dashboard/RecentActivityCard";
import { TotalsRow } from "@/components/dashboard/TotalsRow";
import { UpcomingEventsCard } from "@/components/dashboard/UpcomingEventsCard";
import { WeddingDayContactsCard } from "@/components/dashboard/WeddingDayContactsCard";
import { TopBar } from "@/components/layout/TopBar";
import { readSession } from "@/lib/session";
import { dashboardPolicy, getDashboard } from "@/modules/dashboard";
import { galleryPolicy, photoAlbums } from "@/modules/gallery";
import { authorize } from "@/platform/rbac";

/**
 * The organisers' home (PRD "Dashboard"): every card from the signed-in
 * wedding's real data; cards whose feature isn't built yet say what they
 * come with (decision 73).
 */
export default async function DashboardPage() {
  // Render per request: the data and the "3 h ago" labels must be current,
  // never frozen at build time.
  await connection();
  const session = await readSession();
  // The photographer has their own upload area (API Design).
  if (session?.result.role === "PHOTOGRAPHER") redirect("/photographer");
  const ctx = authorize(
    session?.context ?? null,
    dashboardPolicy,
    "dashboard.view",
  );
  // Albums for the Gallery card, for roles that can see the gallery.
  const galleryRoles: readonly string[] = galleryPolicy["gallery.albums"];
  const [dashboard, albums] = await Promise.all([
    getDashboard(ctx),
    galleryRoles.includes(ctx.role)
      ? photoAlbums(
          authorize(session?.context ?? null, galleryPolicy, "gallery.albums"),
        )
      : Promise.resolve([]),
  ]);
  // One "today" for every card, taken from the data (docs/decisions.md, 40).
  const { today } = dashboard;

  return (
    <>
      {/* The countdown card names the wedding and its date (decision 107). */}
      <TopBar title="Dashboard" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <CountdownCard
          countdown={dashboard.countdown}
          tasks={dashboard.tasks}
        />
        <TotalsRow
          totals={dashboard.totals}
          money={dashboard.money}
          upcomingEvents={dashboard.upcomingEvents}
        />
        <div className="grid gap-6 lg:grid-cols-3">
          <MyTasksCard
            tasks={dashboard.myTasks}
            counts={dashboard.myTaskCounts}
            today={today}
            className="min-w-0 lg:col-span-2"
          />
          <UpcomingEventsCard
            events={dashboard.upcomingEvents}
            className="min-w-0"
          />
        </div>
        {/* Stitch's lower grid (decision 79): cards whose feature comes in
            Phase 2 or 3 hold their place and say so. */}
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <RsvpSummaryCard rsvp={dashboard.rsvp} className="min-w-0" />
          <InvitationsCard
            invitations={dashboard.invitations}
            className="min-w-0"
          />
          <PendingPaymentsCard
            money={dashboard.money}
            today={today}
            className="min-w-0"
          />
          <GalleryCard albums={albums} className="min-w-0" />
          <WebsiteCard website={dashboard.website} className="min-w-0" />
          <WeddingDayContactsCard
            contacts={dashboard.weddingDayContacts}
            className="min-w-0"
          />
        </div>
        <RecentActivityCard
          activity={dashboard.recentActivity}
          className="min-w-0"
        />
      </main>
    </>
  );
}
