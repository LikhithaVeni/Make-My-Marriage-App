import type { Metadata } from "next";
import Link from "next/link";

import { GuestList } from "@/components/guests/GuestList";
import { TopBar } from "@/components/layout/TopBar";
import { ButtonLink, buttonClass } from "@/components/ui/ButtonLink";
import { cardSurface } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  INVITE_STATUS_LABELS,
  RSVP_LABELS,
  SIDE_LABELS,
} from "@/lib/guest-labels";
import { toSearchParams } from "@/lib/search-params";
import { eventNamesOf } from "@/modules/events";
import {
  guestStats,
  INVITE_STATUSES,
  listGuests,
  listGuestsQuerySchema,
  parseGuestQuery,
  RSVP_FILTERS,
  SIDES,
} from "@/modules/guests";

import { guestsContext } from "./guest-access";

export const metadata: Metadata = {
  title: "Guests · Make My Marriage",
};

const fieldClass =
  "mt-1.5 h-11 w-full rounded-control border border-border bg-surface px-3 text-body text-text focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent";
const labelClass = "text-small font-medium text-text";

const inr = (n: number) => n.toLocaleString("en-IN");

/**
 * PRD "Managing guests": the household list with search by name or phone,
 * filters by event, side, RSVP and invitation status (including "no
 * email"), bulk invite to events, and totals. Filters are a plain form in
 * the address, so a filtered list can be bookmarked or shared.
 */
export default async function GuestsPage(props: PageProps<"/guests">) {
  const ctx = await guestsContext("guests.list");
  const search = toSearchParams(await props.searchParams);
  const parsed = parseGuestQuery(search);
  const query = parsed.success ? parsed.data : listGuestsQuerySchema.parse({});
  const [page, events, stats] = await Promise.all([
    listGuests(ctx, query),
    eventNamesOf(ctx),
    guestStats(ctx),
  ]);

  const filtered = [...search.keys()].some((key) => key !== "cursor");
  const more = new URLSearchParams(search);
  if (page.nextCursor) more.set("cursor", page.nextCursor);
  const download = new URLSearchParams(search);
  download.delete("cursor");
  download.set("format", "xlsx");
  const isAdmin = ctx.role === "ADMIN";

  return (
    <>
      <TopBar title="Guests" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <dl className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Totals">
            {[
              ["Households", stats.households],
              ["People", stats.people],
              [SIDE_LABELS.BRIDE, stats.bySide.BRIDE.households],
              [SIDE_LABELS.GROOM, stats.bySide.GROOM.households],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline gap-2">
                <dt className="text-small text-text-muted">{label}</dt>
                <dd className="font-display text-heading text-text">
                  {inr(Number(value))}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/guests/new">Add household</ButtonLink>
            {isAdmin && (
              <ButtonLink href="/guests/import" variant="secondary">
                Import
              </ButtonLink>
            )}
            {stats.households > 0 && (
              // A file download, so a plain link rather than client navigation.
              <a
                href={`/api/v1/guests/export?${download.toString()}`}
                download
                className={buttonClass("secondary")}
              >
                Download Excel
              </a>
            )}
          </div>
        </div>

        <details className={`group p-4 ${cardSurface}`} open={filtered}>
          <summary className="min-h-11 cursor-pointer content-center rounded-control font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent">
            Search and filter
          </summary>
          <form
            action="/guests"
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label htmlFor="filter-q" className={labelClass}>
                Name or phone
              </label>
              <input
                id="filter-q"
                name="q"
                type="search"
                defaultValue={query.q ?? ""}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="filter-side" className={labelClass}>
                Side
              </label>
              <select
                id="filter-side"
                name="side"
                defaultValue={query.side ?? ""}
                className={fieldClass}
              >
                <option value="">Both sides</option>
                {SIDES.map((side) => (
                  <option key={side} value={side}>
                    {SIDE_LABELS[side]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="filter-event" className={labelClass}>
                Invited to
              </label>
              <select
                id="filter-event"
                name="eventId"
                defaultValue={query.eventId ?? ""}
                className={fieldClass}
              >
                <option value="">Any event</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="filter-rsvp" className={labelClass}>
                RSVP for that event
              </label>
              <select
                id="filter-rsvp"
                name="rsvp"
                defaultValue={query.rsvp ?? ""}
                className={fieldClass}
              >
                <option value="">Any answer</option>
                {RSVP_FILTERS.map((status) => (
                  <option key={status} value={status}>
                    {RSVP_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="filter-invite" className={labelClass}>
                Invitation
              </label>
              <select
                id="filter-invite"
                name="inviteStatus"
                defaultValue={query.inviteStatus ?? ""}
                className={fieldClass}
              >
                <option value="">Any</option>
                {INVITE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {INVITE_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="filter-sort" className={labelClass}>
                Sort by
              </label>
              <select
                id="filter-sort"
                name="sort"
                defaultValue={query.sort}
                className={fieldClass}
              >
                <option value="name">Name</option>
                <option value="-updatedAt">Recently changed</option>
              </select>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-small text-text">
              <input
                type="checkbox"
                name="noEmail"
                value="true"
                defaultChecked={query.noEmail === "true"}
                className="size-5 accent-accent"
              />
              Only households without email ({inr(stats.noEmail)})
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
              <button type="submit" className={buttonClass()}>
                Apply
              </button>
              <Link href="/guests" className={buttonClass("secondary")}>
                Clear
              </Link>
            </div>
          </form>
        </details>

        {!parsed.success && (
          <p role="status" className="text-small text-warning">
            {parsed.error.issues.some((issue) => issue.path[0] === "rsvp")
              ? "Choose an event to filter by RSVP; all households are shown."
              : "Some filters in the address weren't recognised, so all households are shown."}
          </p>
        )}

        <section className={`p-6 ${cardSurface}`} aria-label="Guest list">
          {page.guests.length === 0 ? (
            filtered ? (
              <EmptyState
                title="No households match"
                description="Try another search or clear the filters."
              />
            ) : (
              <EmptyState
                title="No guests yet"
                description={
                  isAdmin
                    ? "Add each household with how many are invited and which events, or import them from an Excel or CSV file."
                    : "Add each household with how many are invited and which events."
                }
              >
                <div className="flex flex-wrap justify-center gap-2">
                  <ButtonLink href="/guests/new">Add household</ButtonLink>
                  {isAdmin && (
                    <ButtonLink href="/guests/import" variant="secondary">
                      Import from Excel
                    </ButtonLink>
                  )}
                </div>
              </EmptyState>
            )
          ) : (
            <GuestList
              guests={page.guests}
              events={events}
              canBulkSend={isAdmin}
            />
          )}
        </section>

        {page.nextCursor && (
          <Link
            href={`/guests?${more.toString()}`}
            className={`self-start ${buttonClass("secondary")}`}
          >
            Next page
          </Link>
        )}
      </main>
    </>
  );
}
