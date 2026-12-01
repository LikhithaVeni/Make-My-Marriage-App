import Link from "next/link";

import { Card, CardLink } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { dateParts, formatTimeRange, kolkataDateOf } from "@/lib/format";
import type { Dashboard } from "@/modules/dashboard";

interface UpcomingEventsCardProps {
  events: Dashboard["upcomingEvents"];
  className?: string;
}

/**
 * The next 3 events with date, time, venue and dress code (PRD, "Upcoming
 * events"). One that is under way is highlighted "Live now", as in the
 * Stitch dashboard (decision 79).
 */
export function UpcomingEventsCard({
  events,
  className,
}: UpcomingEventsCardProps) {
  return (
    <Card
      title="Upcoming events"
      className={className}
      aside={events.length > 0 ? `Next ${events.length}` : undefined}
      footer={<CardLink label="View all events" href="/events" available />}
    >
      {events.length === 0 ? (
        <EmptyState
          title="No upcoming events"
          description="Add Haldi, Mehendi, Sangeet and the rest to see them here."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {events.map((event) => {
            const { weekday, day, month } = dateParts(
              kolkataDateOf(event.startAt),
            );
            // Muted text doesn't meet contrast on the tint, so a live row's
            // details use the main text colour (docs/design-system.md).
            const detail = event.live ? "text-text" : "text-text-muted";
            return (
              <li key={event.id}>
                <Link
                  href={`/events/${event.id}`}
                  className={`-mx-3 flex gap-4 rounded-control px-3 py-3 focus-visible:outline-2 focus-visible:outline-accent ${
                    event.live
                      ? "border border-accent/30 bg-accent-tint"
                      : "hover:bg-accent-tint"
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className={`flex w-14 shrink-0 flex-col items-center rounded-control border py-2 ${
                      event.live
                        ? "border-accent/30 bg-surface text-accent"
                        : "border-border bg-bg text-text"
                    }`}
                  >
                    <span
                      className={`text-caption font-medium uppercase ${event.live ? "text-accent" : "text-text-muted"}`}
                    >
                      {month}
                    </span>
                    <span className="font-display text-heading">{day}</span>
                  </div>
                  <div className="min-w-0 wrap-anywhere">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-text">
                      <span className="min-w-0">{event.name}</span>
                      {event.live && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 text-caption font-medium tracking-wider text-surface uppercase">
                          <span
                            aria-hidden="true"
                            className="size-1.5 rounded-full bg-surface"
                          />
                          Live now
                        </span>
                      )}
                    </p>
                    <p className={`text-small ${detail}`}>
                      <span className="sr-only">
                        {weekday} {day} {month},{" "}
                      </span>
                      {formatTimeRange(event.startAt, event.endAt)} ·{" "}
                      {event.venueName}
                    </p>
                    {event.dressCode && (
                      <p
                        className={`mt-1 text-caption tracking-wider uppercase ${detail}`}
                      >
                        <span className="sr-only">Dress code: </span>
                        {event.dressCode}
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
