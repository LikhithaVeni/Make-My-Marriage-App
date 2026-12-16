import { CardLink, cardSurface } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";
import { formatRupeesShort } from "@/lib/format";
import type { Dashboard } from "@/modules/dashboard";

interface TotalsRowProps {
  totals: Dashboard["totals"];
  money: Dashboard["money"];
  /** For the Events tile's "Next: Haldi". */
  upcomingEvents: Dashboard["upcomingEvents"];
}

interface Tile {
  label: string;
  icon: IconName;
  value: React.ReactNode;
  /** Beside the value, e.g. the pending amount. */
  badge?: React.ReactNode;
  detail: React.ReactNode;
  link: { label: string; href: string; available: boolean };
}

const notYet = <span className="text-text-muted">—</span>;
const inr = (n: number) => n.toLocaleString("en-IN");

/**
 * The PRD's Totals card as a row of tiles: events, vendors, guests and money
 * spent, with an icon and a one-line breakdown each, as in the Stitch
 * dashboard (decision 79). A tile whose feature isn't built yet says what it
 * comes with (decisions 38 and 73).
 */
export function TotalsRow({ totals, money, upcomingEvents }: TotalsRowProps) {
  const next = upcomingEvents[0];
  const tiles: Tile[] = [
    {
      label: "Events",
      icon: "calendar",
      value: inr(totals.events),
      detail:
        totals.events === 0
          ? "None added yet"
          : next
            ? `${next.live ? "Now" : "Next"}: ${next.name}`
            : "All events are over",
      link: { label: "View events", href: "/events", available: true },
    },
    {
      label: "Vendors",
      icon: "store",
      value: totals.vendors === null ? notYet : inr(totals.vendors),
      detail:
        totals.vendors === null
          ? "Comes with vendors"
          : `${inr(totals.vendorsBooked ?? 0)} booked · ${inr(totals.vendorsEnquiring ?? 0)} enquiring`,
      link: {
        label: "Manage vendors",
        href: "/vendors",
        available: totals.vendors !== null,
      },
    },
    {
      label: "Guests",
      icon: "guests",
      value: totals.households === null ? notYet : inr(totals.households),
      detail:
        totals.households === null
          ? "Comes with the guest list"
          : `${totals.households === 1 ? "household" : "households"} · ${inr(totals.people ?? 0)} ${totals.people === 1 ? "person" : "people"}`,
      link: {
        label: "Guest list",
        href: "/guests",
        available: totals.households !== null,
      },
    },
    {
      label: "Spent",
      icon: "wallet",
      value: money ? formatRupeesShort(money.spentPaise) : notYet,
      badge:
        money && money.pendingPaise > 0 ? (
          <span className="inline-flex items-center rounded-full border border-warning/30 px-2 text-caption font-medium whitespace-nowrap text-warning">
            {formatRupeesShort(money.pendingPaise)} pending
          </span>
        ) : undefined,
      detail: !money
        ? "Comes with expenses"
        : money.pendingPaise > 0
          ? "Paid so far"
          : "Paid so far · nothing pending",
      link: {
        label: "View expenses",
        href: "/expenses",
        available: money !== null,
      },
    },
  ];

  return (
    <section aria-label="Totals">
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        {tiles.map((tile) => (
          <li
            key={tile.label}
            className={`flex min-w-0 flex-col p-4 md:p-6 ${cardSurface}`}
          >
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2 text-text-muted">
                <p className="text-small">{tile.label}</p>
                <Icon name={tile.icon} />
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-display text-title text-accent">
                  {tile.value}
                </span>
                {tile.badge}
              </p>
              <p className="mt-1 text-small wrap-anywhere text-text-muted">
                {tile.detail}
              </p>
            </div>
            <div className="mt-4 border-t border-border pt-1">
              <CardLink
                label={tile.link.label}
                href={tile.link.href}
                available={tile.link.available}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
