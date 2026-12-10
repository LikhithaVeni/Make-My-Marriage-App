import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { BulkSend } from "@/components/invitations/BulkSend";
import {
  type WhatsappRow,
  WhatsappList,
} from "@/components/invitations/WhatsappList";
import { TopBar } from "@/components/layout/TopBar";
import { ButtonLink, buttonClass } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatTimeAgo } from "@/lib/format";
import { INVITE_STATUS_LABELS } from "@/lib/guest-labels";
import { readSession } from "@/lib/session";
import { eventNamesOf } from "@/modules/events";
import {
  guestStats,
  listGuests,
  listGuestsQuerySchema,
} from "@/modules/guests";
import { emailQueue, invitationsPolicy } from "@/modules/invitations";
import { authorize } from "@/platform/rbac";

export const metadata: Metadata = {
  title: "Invitations · WedHub",
};

const inr = (n: number) => n.toLocaleString("en-IN");

/** Admins and Managers; anyone else goes back to the dashboard. */
async function invitationsContext() {
  const session = await readSession();
  const role = session?.result.role;
  const roles: readonly string[] = invitationsPolicy["invitations.send"];
  if (!session || !role || !roles.includes(role)) redirect("/dashboard");
  return authorize(session.context, invitationsPolicy, "invitations.send");
}

/**
 * PRD "Sending invitations" (decision 84): where the invitations stand,
 * bulk email for Admins (everyone not sent yet; reminders to everyone who
 * hasn't answered), the email queue, and the "Send via WhatsApp" list of
 * households without email.
 */
export default async function InvitationsPage(
  props: PageProps<"/invitations">,
) {
  const ctx = await invitationsContext();
  const isAdmin = ctx.role === "ADMIN";
  const search = await props.searchParams;
  const showAll = search.show === "all";
  const cursor = typeof search.cursor === "string" ? search.cursor : undefined;

  const [stats, events, whatsapp, queue] = await Promise.all([
    guestStats(ctx),
    eventNamesOf(ctx),
    listGuests(
      ctx,
      listGuestsQuerySchema.parse({
        noEmail: "true",
        ...(!showAll && { inviteStatus: "NOT_SENT" }),
        ...(cursor && { cursor }),
      }),
    ).catch(() =>
      // A stale page link: start from the first page.
      listGuests(
        ctx,
        listGuestsQuerySchema.parse({
          noEmail: "true",
          ...(!showAll && { inviteStatus: "NOT_SENT" }),
        }),
      ),
    ),
    isAdmin ? emailQueue(ctx) : null,
  ]);

  const rows: WhatsappRow[] = whatsapp.guests.map((guest) => ({
    id: guest.id,
    name: guest.name,
    phone: guest.phone,
    inviteStatus: guest.inviteStatus,
    canRemind:
      guest.inviteStatus !== "NOT_SENT" &&
      guest.rsvp.some((answer) => answer.status === "PENDING"),
  }));
  const more = new URLSearchParams({
    ...(showAll && { show: "all" }),
    ...(whatsapp.nextCursor && { cursor: whatsapp.nextCursor }),
  });

  return (
    <>
      <TopBar title="Invitations" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        {stats.households === 0 ? (
          <Card title="No guests yet" className="max-w-3xl">
            <EmptyState
              title="Add households first"
              description="Each household gets its own invitation link to send by email or WhatsApp."
            >
              <ButtonLink href="/guests/new">Add household</ButtonLink>
            </EmptyState>
          </Card>
        ) : (
          <>
            <dl
              className="flex flex-wrap gap-x-6 gap-y-2"
              aria-label="Invitations so far"
            >
              {(
                [
                  [
                    INVITE_STATUS_LABELS.NOT_SENT,
                    stats.byInviteStatus.NOT_SENT,
                  ],
                  [INVITE_STATUS_LABELS.SENT, stats.byInviteStatus.SENT],
                  [INVITE_STATUS_LABELS.OPENED, stats.byInviteStatus.OPENED],
                  ["No email", stats.noEmail],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex items-baseline gap-2">
                  <dt className="text-small text-text-muted">{label}</dt>
                  <dd className="font-display text-heading text-text">
                    {inr(value)}
                  </dd>
                </div>
              ))}
            </dl>

            {isAdmin && (
              <div className="grid max-w-5xl gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
                <Card title="Email everyone">
                  <BulkSend events={events} />
                </Card>
                {queue && (
                  <Card title="Email queue">
                    {!queue.emailSetUp && (
                      <p
                        role="status"
                        className="mb-4 rounded-control border border-warning/40 p-3 text-small text-warning"
                      >
                        Email isn&apos;t set up on this server, so nothing
                        actually leaves. Whoever runs the app needs to add the
                        Gmail or Resend settings.
                      </p>
                    )}
                    <dl className="flex flex-col gap-2 text-small">
                      <div className="flex justify-between gap-4">
                        <dt className="text-text-muted">Waiting to send</dt>
                        <dd className="font-medium text-text">
                          {inr(queue.queued)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-text-muted">
                          Sent in the last 24 hours
                        </dt>
                        <dd className="font-medium text-text">
                          {inr(queue.sentToday)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-text-muted">Failed</dt>
                        <dd
                          className={`font-medium ${queue.failedCount > 0 ? "text-danger" : "text-text"}`}
                        >
                          {inr(queue.failedCount)}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-3 text-small text-text-muted">
                      Up to {inr(queue.dailyLimit)} emails go out in any 24
                      hours; the rest wait and go out automatically.
                    </p>
                    {queue.failed.length > 0 && (
                      <ul className="mt-3 flex flex-col gap-1 text-small">
                        {queue.failed.map((failure, index) => (
                          <li key={index} className="wrap-anywhere text-danger">
                            {failure.label} · {formatTimeAgo(failure.at)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                )}
              </div>
            )}

            <Card
              title="Send via WhatsApp"
              className="max-w-5xl"
              aside={
                <Link
                  href={showAll ? "/invitations" : "/invitations?show=all"}
                  className="rounded-control text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {showAll ? "Show not sent only" : "Show all without email"}
                </Link>
              }
            >
              <p className="mb-2 text-small text-text-muted">
                {showAll
                  ? "Every household without email."
                  : "Households without email that haven't been sent their invitation."}{" "}
                Each button opens WhatsApp with the message typed in; press Send
                there.
                {!isAdmin &&
                  " Households with email can be sent theirs from their page."}
              </p>
              {rows.length === 0 ? (
                <EmptyState
                  title={showAll ? "Everyone has an email" : "All shared"}
                  description={
                    showAll
                      ? "Every household can get its invitation by email."
                      : "Every household without email has been sent its invitation."
                  }
                />
              ) : (
                <WhatsappList rows={rows} />
              )}
              {whatsapp.nextCursor && (
                <Link
                  href={`/invitations?${more.toString()}`}
                  className={`mt-4 ${buttonClass("secondary")}`}
                >
                  Next page
                </Link>
              )}
            </Card>
          </>
        )}
      </main>
    </>
  );
}
