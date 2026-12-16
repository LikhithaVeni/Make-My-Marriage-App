import type { Metadata } from "next";
import Link from "next/link";

import { FormAlert } from "@/components/auth/FormAlert";
import { EventForm } from "@/components/events/EventForm";
import { TopBar } from "@/components/layout/TopBar";
import { Card } from "@/components/ui/Card";
import { eventCoverUrls } from "@/modules/events";

import { can, eventOr404, eventsContext } from "../../event-access";

export const metadata: Metadata = {
  title: "Edit event · WedHub",
};

/**
 * PRD "Events": Admins and Managers edit details and the cover photo
 * (decision 94); the livestream is Admin only.
 */
export default async function EditEventPage(
  props: PageProps<"/events/[id]/edit">,
) {
  const ctx = await eventsContext("events.update");
  const event = await eventOr404(ctx, (await props.params).id);
  const covers = await eventCoverUrls(ctx);
  // Set by the add form when the event was saved but its cover wasn't.
  const coverFailed = (await props.searchParams).cover === "failed";

  return (
    <>
      <TopBar title={`Edit ${event.name}`} />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link
          href={`/events/${event.id}`}
          className="self-start rounded-control text-small font-medium wrap-anywhere text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          ← {event.name}
        </Link>
        {coverFailed && (
          <div className="max-w-3xl">
            <FormAlert title="The event was added, but its cover photo didn't upload.">
              Choose the photo again below and save.
            </FormAlert>
          </div>
        )}
        <Card title="Event details" className="max-w-3xl">
          <EventForm
            event={event}
            canSetLivestream={can(ctx.role, "events.livestream")}
            coverUrl={covers[event.id] ?? null}
          />
        </Card>
      </main>
    </>
  );
}
