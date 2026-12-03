import type { Metadata } from "next";
import Link from "next/link";

import { DeleteGuestButton } from "@/components/guests/DeleteGuestButton";
import { InvitationLink } from "@/components/guests/InvitationLink";
import { TopBar } from "@/components/layout/TopBar";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { formatPhone, formatTimeAgo } from "@/lib/format";
import {
  INVITE_STATUS_LABELS,
  INVITE_STATUS_TONES,
  RSVP_LABELS,
  RSVP_TONES,
  SIDE_LABELS,
} from "@/lib/guest-labels";

import { guestOr404, guestsContext } from "../guest-access";

export const metadata: Metadata = {
  title: "Household · Make My Marriage",
};

const linkClass =
  "rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent";

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0 sm:flex-row sm:gap-6">
      <dt className="shrink-0 text-small text-text-muted sm:w-36">{label}</dt>
      <dd className="min-w-0 wrap-anywhere text-text">{children}</dd>
    </div>
  );
}

const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

/**
 * One household (API Design `GET /guests/{id}`): details, its answer for
 * each invited event, and its invitation link (PRD "Guest record").
 */
export default async function GuestPage(props: PageProps<"/guests/[id]">) {
  const ctx = await guestsContext("guests.view");
  const guest = await guestOr404(ctx, (await props.params).id);
  const isAdmin = ctx.role === "ADMIN";

  return (
    <>
      <TopBar title="Household" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link href="/guests" className={`self-start text-small ${linkClass}`}>
          ← Guests
        </Link>

        <Card
          title={guest.name}
          className="max-w-3xl wrap-anywhere"
          aside={
            <ButtonLink href={`/guests/${guest.id}/edit`} variant="secondary">
              Edit
            </ButtonLink>
          }
        >
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <span className="text-text-muted">{SIDE_LABELS[guest.side]}</span>
            <Badge tone={INVITE_STATUS_TONES[guest.inviteStatus]}>
              {INVITE_STATUS_LABELS[guest.inviteStatus]}
            </Badge>
          </div>
          <dl className="divide-y divide-border">
            <Row label="Phone">
              <a href={`tel:${guest.phone}`} className={linkClass}>
                {formatPhone(guest.phone)}
              </a>
            </Row>
            <Row label="Email">
              {guest.email ?? (
                <span className="text-text-muted">
                  No email: they&apos;ll get their invitation on WhatsApp
                </span>
              )}
            </Row>
            <Row label="People invited">{people(guest.allowedCount)}</Row>
            {guest.notes && (
              <Row label="Notes">
                <p className="whitespace-pre-line">{guest.notes}</p>
              </Row>
            )}
            <Row label="Added">{formatTimeAgo(guest.createdAt)}</Row>
          </dl>
        </Card>

        <Card title="Events and RSVPs" className="max-w-3xl">
          {guest.rsvp.length === 0 ? (
            <p className="text-warning">
              Not invited to any event: its events were deleted.{" "}
              <Link href={`/guests/${guest.id}/edit`} className={linkClass}>
                Choose events
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {guest.rsvp.map((answer) => (
                <li
                  key={answer.eventId}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0"
                >
                  <Link
                    href={`/events/${answer.eventId}`}
                    className={`min-w-0 wrap-anywhere ${linkClass}`}
                  >
                    {answer.eventName}
                  </Link>
                  <span className="flex items-center gap-2 text-small text-text-muted">
                    {answer.status === "ATTENDING" &&
                      answer.count !== null &&
                      people(answer.count)}
                    <Badge tone={RSVP_TONES[answer.status]}>
                      {RSVP_LABELS[answer.status]}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-small text-text-muted">
            Guests answer for each event on their invitation page.
          </p>
        </Card>

        <Card title="Invitation link" className="max-w-3xl">
          <InvitationLink
            guestId={guest.id}
            url={guest.inviteUrl}
            canRenew={isAdmin}
          />
          <p className="mt-3 text-small text-text-muted">
            Their personal invitation page, with RSVP, comes with Invitations;
            this link will open it. Sending by email and WhatsApp comes then
            too.
          </p>
        </Card>

        {isAdmin && (
          <div className="max-w-3xl">
            <DeleteGuestButton guestId={guest.id} label={guest.name} />
          </div>
        )}
      </main>
    </>
  );
}
