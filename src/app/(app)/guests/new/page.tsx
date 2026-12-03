import type { Metadata } from "next";
import Link from "next/link";

import { GuestForm } from "@/components/guests/GuestForm";
import { TopBar } from "@/components/layout/TopBar";
import { Card } from "@/components/ui/Card";
import { eventChoices } from "@/lib/event-choices";

import { guestsContext } from "../guest-access";

export const metadata: Metadata = {
  title: "Add household · Make My Marriage",
};

/** PRD key flow F5, step 1: add a household (Admin, Manager). */
export default async function NewGuestPage() {
  const ctx = await guestsContext("guests.create");
  const { events, onWeddingDay } = await eventChoices(ctx);
  return (
    <>
      <TopBar title="Add household" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link
          href="/guests"
          className="self-start rounded-control text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          ← Guests
        </Link>
        <Card title="Household" className="max-w-3xl">
          <GuestForm events={events} defaultEventIds={onWeddingDay} />
        </Card>
      </main>
    </>
  );
}
