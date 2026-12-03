import type { Metadata } from "next";
import Link from "next/link";

import { GuestImport } from "@/components/guests/GuestImport";
import { TopBar } from "@/components/layout/TopBar";
import { Card } from "@/components/ui/Card";
import { eventChoices } from "@/lib/event-choices";

import { guestsContext } from "../guest-access";

export const metadata: Metadata = {
  title: "Import guests · Make My Marriage",
};

const COLUMNS: [string, string][] = [
  ["Name", "The household, e.g. Ramesh Sharma family"],
  ["Phone", "98765 43210, or with +91"],
  ["Side", "Bride or Groom"],
  ["People", "How many are invited, 1 to 20"],
  ["Email", "Optional"],
  [
    "Events",
    "Optional. Event names separated by commas, or All. Empty means the wedding-day events.",
  ],
  ["Notes", "Optional"],
];

/**
 * PRD key flow F5 step 2: an Admin imports households from Excel or CSV,
 * seeing errors and phones already on the list before anything is saved.
 */
export default async function ImportGuestsPage() {
  const ctx = await guestsContext("guests.import");
  const { events, onWeddingDay } = await eventChoices(ctx);
  return (
    <>
      <TopBar title="Import guests" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link
          href="/guests"
          className="self-start rounded-control text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          ← Guests
        </Link>
        <div className="grid max-w-5xl gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
          <Card title="Choose a file">
            <GuestImport
              events={events.map(({ id, name }) => ({ id, name }))}
              weddingDayEvents={events
                .filter((event) => onWeddingDay.includes(event.id))
                .map((event) => event.name)}
            />
          </Card>
          <Card title="Columns in the first row">
            <dl className="flex flex-col gap-3 text-small">
              {COLUMNS.map(([name, help]) => (
                <div key={name}>
                  <dt className="font-medium text-text">{name}</dt>
                  <dd className="text-text-muted">{help}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-small text-text-muted">
              A list downloaded with <strong>Download Excel</strong> has these
              columns, so it can be edited and imported back.
            </p>
          </Card>
        </div>
      </main>
    </>
  );
}
