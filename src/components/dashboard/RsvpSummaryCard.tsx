import { Card, CardLink } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Stat } from "@/components/ui/Stat";
import type { Dashboard } from "@/modules/dashboard";

interface RsvpSummaryCardProps {
  rsvp: Dashboard["rsvp"];
  className?: string;
}

const inr = (n: number) => n.toLocaleString("en-IN");

/**
 * Stitch's RSVP summary card (PRD dashboard: "Households invited,
 * households replied, people attending per event"; decision 87).
 */
export function RsvpSummaryCard({ rsvp, className }: RsvpSummaryCardProps) {
  const households = rsvp ? rsvp.replied + rsvp.pending : 0;
  return (
    <Card
      title="RSVP summary"
      className={className}
      aside={<Icon name="rsvp" />}
      footer={<CardLink label="Guest list" href="/guests" available />}
    >
      {!rsvp || households === 0 ? (
        <EmptyState
          title="No answers yet"
          description="Households answer for each event on their invitation; the replies and headcounts show here."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Replied" value={inr(rsvp.replied)} />
            <Stat label="Waiting" value={inr(rsvp.pending)} />
          </div>
          <ProgressBar
            value={rsvp.replied}
            max={households}
            label="Households replied"
          />
          {rsvp.byEvent.length > 0 && (
            <ul className="flex flex-col gap-1.5 text-small">
              {rsvp.byEvent.map((event) => (
                <li
                  key={event.eventId}
                  className="flex items-baseline justify-between gap-3"
                >
                  <span className="min-w-0 truncate text-text">
                    {event.name}
                  </span>
                  <span className="shrink-0 text-text-muted">
                    {inr(event.attendingPeople)} attending
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
