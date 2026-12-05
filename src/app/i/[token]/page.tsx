import type { Metadata } from "next";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { Monogram } from "@/components/brand/Monogram";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import {
  formatDate,
  formatDayHeading,
  formatTimeFrom,
  formatTimeRange,
  kolkataDateOf,
} from "@/lib/format";
import { readSession } from "@/lib/session";
import type { GuestEventView } from "@/modules/events";
import { type InvitationView, openInvitation } from "@/modules/invitations";
import { AppError } from "@/platform/errors";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";

export const metadata: Metadata = {
  title: "Your invitation · Make My Marriage",
  // A household's private page: never indexed, and the link (the only
  // credential) isn't passed on to sites it links to.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const card = "rounded-card border border-border bg-surface";

const seats = (n: number) => `${n} ${n === 1 ? "seat" : "seats"} reserved`;

/** A short page for a link that can't be shown, in the invitation's style. */
function Notice({ title, children }: { title: string; children: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <h1 className="font-display text-heading text-text">{title}</h1>
      <p className="text-text-muted">{children}</p>
    </main>
  );
}

function EventCard({ event }: { event: GuestEventView }) {
  const day = kolkataDateOf(event.startAt);
  return (
    <article className={`p-5 sm:p-6 ${card}`}>
      <h2 className="font-display text-heading wrap-anywhere text-text">
        {event.name}
      </h2>
      <dl className="mt-3 flex flex-col gap-2 text-small text-text-muted">
        <div className="flex gap-2">
          <dt className="sr-only">When</dt>
          <Icon name="clock" className="mt-0.5 size-4.5" />
          <dd>
            {formatDayHeading(day)}
            <br />
            {formatTimeRange(event.startAt, event.endAt)}
            {event.muhurthamAt && (
              <span className="block">
                Muhurtham at {formatTimeFrom(event.startAt, event.muhurthamAt)}
              </span>
            )}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="sr-only">Where</dt>
          <Icon name="pin" className="mt-0.5 size-4.5" />
          <dd className="min-w-0 wrap-anywhere">
            <span className="block text-text">{event.venue.name}</span>
            <span className="block">{event.venue.address}</span>
            <a
              href={event.venue.mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              className="mt-1 inline-flex min-h-11 items-center rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
            >
              Directions ↗<span className="sr-only"> (opens Google Maps)</span>
            </a>
          </dd>
        </div>
        {event.dressCode && (
          <div className="flex items-center gap-2 self-start rounded-control border border-border bg-bg px-3 py-1.5">
            <dt className="sr-only">Dress code</dt>
            <Icon name="dress" className="size-4" />
            <dd className="wrap-anywhere">Dress code: {event.dressCode}</dd>
          </div>
        )}
      </dl>
      {event.instructions && (
        <p className="mt-4 text-small wrap-anywhere whitespace-pre-line text-text">
          {event.instructions}
        </p>
      )}
    </article>
  );
}

function Invitation({ invitation }: { invitation: InvitationView }) {
  const { household, wedding, events } = invitation;
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 pt-8 pb-12">
      {invitation.preview && (
        <p
          role="status"
          className="rounded-control border border-warning/40 bg-surface p-3 text-small text-warning"
        >
          Preview: this is what {household.name} sees. Your visit isn&apos;t
          counted as them opening it.
        </p>
      )}

      <header className="flex flex-col items-center gap-3 text-center">
        <Monogram initials={wedding.monogram} />
        <h1 className="font-display text-title wrap-anywhere text-text">
          Dear {household.name},
        </h1>
        <p className="wrap-anywhere text-text-muted">
          {wedding.brideName} &amp; {wedding.groomName} {wedding.tagline}
        </p>
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1 text-small font-medium text-text-muted">
          <Icon name="calendar" className="size-4 text-accent" />
          {formatDate(wedding.date, "long")} · {wedding.city}
        </p>
        <span aria-hidden="true" className="mt-2 h-px w-20 bg-border" />
      </header>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 p-4 ${card}`}
      >
        <p className="flex items-center gap-2.5 text-small font-medium text-text">
          <Icon name="mail" className="size-5 text-accent" />
          Private invitation · {seats(household.allowedCount)}
        </p>
        <Badge>Household link</Badge>
      </div>

      {wedding.description && (
        <p
          className={`p-5 wrap-anywhere whitespace-pre-line text-text ${card}`}
        >
          {wedding.description}
        </p>
      )}

      <section aria-label="Your events" className="flex flex-col gap-5">
        {events.length === 0 ? (
          <p className={`p-5 text-center text-text-muted ${card}`}>
            Your events will appear here soon.
          </p>
        ) : (
          events.map((event) => <EventCard key={event.id} event={event} />)
        )}
      </section>

      <footer className="mt-4 text-center text-caption text-text-muted">
        <p className="wrap-anywhere">{wedding.title}</p>
        <p>by Make My Marriage</p>
      </footer>
    </main>
  );
}

/**
 * A household's invitation (PRD "Invitation page", key flow F6 step 1;
 * decision 82): the greeting, the couple, and only the events this
 * household is invited to. No login: the link is the credential. RSVP,
 * the gallery and the livestream join later steps.
 */
export default async function InvitationPage({
  params,
}: PageProps<"/i/[token]">) {
  const { token } = await params;
  let invitation: InvitationView | null;
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(await headers())}`,
      PUBLIC_RATE_LIMIT,
    );
    const session = await readSession();
    invitation = await openInvitation(token, {
      weddingId: session?.context.weddingId ?? null,
    });
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AppError && err.code === "RATE_LIMITED") {
      return (
        <Notice title="Please wait a minute">
          This page was opened many times in a short while. Try again in a
          minute.
        </Notice>
      );
    }
    throw err;
  }
  if (!invitation) {
    return (
      <Notice title="This invitation link isn't valid">
        It may have been replaced by a newer link. Please ask the family who
        invited you to send it again.
      </Notice>
    );
  }
  return <Invitation invitation={invitation} />;
}
