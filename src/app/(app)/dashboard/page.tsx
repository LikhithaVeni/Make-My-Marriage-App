import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ComingSoonCard } from "@/components/dashboard/ComingSoonCard";
import { CountdownCard } from "@/components/dashboard/CountdownCard";
import { GettingStartedCard } from "@/components/dashboard/GettingStartedCard";
import { MyTasksCard } from "@/components/dashboard/MyTasksCard";
import { PendingPaymentsCard } from "@/components/dashboard/PendingPaymentsCard";
import { RecentActivityCard } from "@/components/dashboard/RecentActivityCard";
import { TotalsRow } from "@/components/dashboard/TotalsRow";
import { UpcomingEventsCard } from "@/components/dashboard/UpcomingEventsCard";
import { WeddingDayContactsCard } from "@/components/dashboard/WeddingDayContactsCard";
import { TopBar } from "@/components/layout/TopBar";
import { formatDate } from "@/lib/format";
import { readSession } from "@/lib/session";
import { dashboardPolicy, getDashboard } from "@/modules/dashboard";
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
  const dashboard = await getDashboard(ctx);
  // One "today" for every card, taken from the data (docs/decisions.md, 40).
  const { today } = dashboard;

  return (
    <>
      <TopBar
        title="Dashboard"
        subtitle={`${dashboard.countdown.title} · ${formatDate(dashboard.countdown.date)}`}
      />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <CountdownCard
          countdown={dashboard.countdown}
          tasks={dashboard.tasks}
        />
        <GettingStartedCard
          dashboard={dashboard}
          canInvite={ctx.role === "ADMIN"}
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
          <ComingSoonCard
            title="RSVP summary"
            icon="rsvp"
            comesWith="Comes with RSVPs in Phase 2"
            description="Who has replied, who hasn't, and the headcount for each event."
            link={{ label: "Guest list", href: "/guests" }}
            className="min-w-0"
          />
          <ComingSoonCard
            title="Invitations"
            icon="send"
            comesWith="Comes with invitations in Phase 2"
            description="How many are not sent, sent and opened, with sending by email and WhatsApp."
            link={{ label: "Send invitations", href: "/invitations" }}
            className="min-w-0"
          />
          <PendingPaymentsCard
            money={dashboard.money}
            today={today}
            className="min-w-0"
          />
          <ComingSoonCard
            title="Gallery"
            icon="gallery"
            comesWith="Comes with the gallery in Phase 3"
            description="Guest and professional photos, the latest uploads and event QR codes."
            link={{ label: "Open gallery", href: "/gallery" }}
            className="min-w-0"
          />
          <ComingSoonCard
            title="Wedding website"
            icon="globe"
            comesWith="Comes with the website in Phase 2"
            description="Your public wedding page link to copy or share on WhatsApp, and the livestream."
            link={{ label: "Website settings", href: "/website" }}
            className="min-w-0"
          />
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
