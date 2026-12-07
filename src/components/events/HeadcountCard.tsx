import Link from "next/link";

import { buttonClass } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Stat } from "@/components/ui/Stat";
import type { HeadcountView } from "@/modules/invitations";

const inr = (n: number) => n.toLocaleString("en-IN");
const linkClass =
  "rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent";

/**
 * PRD "Per-event headcount": who is coming to this event, and one button
 * each for the Excel and PDF files caterers and venues need (decision 88).
 */
export function HeadcountCard({
  headcount,
  className,
}: {
  headcount: HeadcountView;
  className?: string;
}) {
  const { event, totals, pending, notAttending } = headcount;
  const invited = totals.households + pending.households + notAttending;
  const download = (format: "xlsx" | "pdf") =>
    `/api/v1/events/${event.id}/headcount?format=${format}`;

  return (
    <Card
      title="Headcount"
      description="For the caterer and the venue: households attending, by name, with how many people."
      className={className}
      footer={
        invited > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <div className="flex flex-wrap gap-2">
              {/* File downloads, so plain links rather than client navigation. */}
              <a href={download("xlsx")} download className={buttonClass()}>
                Download Excel
              </a>
              <a
                href={download("pdf")}
                download
                className={buttonClass("secondary")}
              >
                Download PDF
              </a>
            </div>
            <Link
              href={`/guests?eventId=${event.id}`}
              className={`text-small ${linkClass}`}
            >
              Households invited →
            </Link>
          </div>
        ) : undefined
      }
    >
      {invited === 0 ? (
        <EmptyState
          title={`No households invited to ${event.name} yet`}
          description="Choose this event for households in Guests; their answers add up here."
        />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat
            label="People attending"
            value={inr(totals.people)}
            detail={`${inr(totals.households)} ${totals.households === 1 ? "household" : "households"}`}
          />
          <Stat
            label="Not answered yet"
            value={inr(pending.households)}
            detail={
              pending.households > 0
                ? `${pending.households === 1 ? "household" : "households"}, up to ${inr(pending.upTo)} more ${pending.upTo === 1 ? "person" : "people"}`
                : "Everyone has answered"
            }
          />
          <Stat
            label="Not attending"
            value={inr(notAttending)}
            detail={notAttending === 1 ? "household" : "households"}
          />
        </div>
      )}
    </Card>
  );
}
