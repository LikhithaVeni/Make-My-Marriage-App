import type { Metadata } from "next";
import Link from "next/link";

import { GuestForm } from "@/components/guests/GuestForm";
import { TopBar } from "@/components/layout/TopBar";
import { Card } from "@/components/ui/Card";
import { eventChoices } from "@/lib/event-choices";

import { guestOr404, guestsContext } from "../../guest-access";

export const metadata: Metadata = {
  title: "Edit household · Make My Marriage",
};

/** Edit a household's details or events (API Design `PATCH /guests/{id}`). */
export default async function EditGuestPage(
  props: PageProps<"/guests/[id]/edit">,
) {
  const ctx = await guestsContext("guests.update");
  const [guest, { events }] = await Promise.all([
    (async () => guestOr404(ctx, (await props.params).id))(),
    eventChoices(ctx),
  ]);
  return (
    <>
      <TopBar title="Edit household" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link
          href={`/guests/${guest.id}`}
          className="self-start rounded-control text-small font-medium wrap-anywhere text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          ← {guest.name}
        </Link>
        <Card title="Household" className="max-w-3xl">
          <GuestForm guest={guest} events={events} defaultEventIds={[]} />
        </Card>
      </main>
    </>
  );
}
