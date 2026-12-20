import type { Metadata } from "next";
import Link from "next/link";

import { DeleteEventButton } from "@/components/events/DeleteEventButton";
import { HeadcountCard } from "@/components/events/HeadcountCard";
import { UploadQrCard } from "@/components/events/UploadQrCard";
import { AlbumCover } from "@/components/gallery/AlbumCover";
import { TopBar } from "@/components/layout/TopBar";
import { ExpenseList } from "@/components/expenses/ExpenseList";
import { TaskList } from "@/components/tasks/TaskList";
import { FindNearby } from "@/components/vendors/FindNearby";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  formatDayHeading,
  formatTimeFrom,
  formatTimeRange,
  formatRupees,
  kolkataDateOf,
  todayInKolkata,
} from "@/lib/format";
import { eventCoverUrls } from "@/modules/events";
import { listExpenses, listExpensesQuerySchema } from "@/modules/expenses";
import {
  eventHeadcount,
  eventShareText,
  whatsappUrl,
} from "@/modules/invitations";
import { listTasks, listTasksQuerySchema } from "@/modules/tasks";

import { can, eventOr404, eventsContext } from "../event-access";

export const metadata: Metadata = {
  title: "Event · WedHub",
};

const linkClass =
  "rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent";

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0 sm:flex-row sm:gap-6">
      <dt className="shrink-0 text-small text-text-muted sm:w-40">{label}</dt>
      <dd className="min-w-0 wrap-anywhere text-text">{children}</dd>
    </div>
  );
}

/**
 * PRD "Event detail": the event's details. Tasks, expenses, guests and photos
 * for the event join this page as those features arrive (decision 70).
 */
export default async function EventPage(props: PageProps<"/events/[id]">) {
  const ctx = await eventsContext("events.view");
  const event = await eventOr404(ctx, (await props.params).id);
  const startDay = kolkataDateOf(event.startAt);
  // PRD "Event detail": the event's tasks, expenses and headcount (photos
  // join with the gallery). Viewing an event and the headcount are both
  // Admin and Manager (API Design).
  const [{ tasks }, { expenses }, headcount, covers] = await Promise.all([
    listTasks(
      ctx,
      listTasksQuerySchema.parse({ eventId: event.id, limit: 100 }),
    ),
    listExpenses(
      ctx,
      listExpensesQuerySchema.parse({ eventId: event.id, limit: 100 }),
    ),
    eventHeadcount(ctx, event.id),
    eventCoverUrls(ctx),
  ]);
  const canEdit = can(ctx.role, "events.update");
  const spentPaise = expenses
    .filter((expense) => expense.status === "PAID")
    .reduce((sum, expense) => sum + expense.amountPaise, 0);
  const pendingPaise = expenses
    .filter((expense) => expense.status === "PENDING")
    .reduce((sum, expense) => sum + expense.amountPaise, 0);
  const completed = tasks.filter((task) => task.status === "COMPLETED").length;

  return (
    <>
      <TopBar title={event.name} />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link href="/events" className={`self-start text-small ${linkClass}`}>
          ← Events
        </Link>

        {/* The event album's cover (decision 94). */}
        <div className="flex items-center gap-4">
          <AlbumCover
            photoUrl={covers[event.id]}
            sizes="96px"
            priority
            className="w-24 shrink-0 rounded-control border border-border"
          />
          <div className="flex flex-col gap-1">
            <p className="text-small text-text-muted">
              {covers[event.id]
                ? "Its own cover photo, shown on the event's photo album."
                : "The floral cover, shown on the event's photo album."}
            </p>
            {canEdit && (
              <Link
                href={`/events/${event.id}/edit`}
                className={`self-start text-small ${linkClass}`}
              >
                {covers[event.id] ? "Change cover photo" : "Add cover photo"}
              </Link>
            )}
          </div>
        </div>

        <Card
          title="Details"
          className="max-w-3xl"
          aside={
            canEdit ? (
              <ButtonLink href={`/events/${event.id}/edit`} variant="secondary">
                Edit details
              </ButtonLink>
            ) : undefined
          }
          footer={
            <a
              href={whatsappUrl(null, eventShareText(event))}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-11 items-center text-small ${linkClass}`}
            >
              Share on WhatsApp
              <span aria-hidden="true"> ↗</span>
              <span className="sr-only">
                {" "}
                (opens WhatsApp with the event&apos;s details)
              </span>
            </a>
          }
        >
          <dl className="divide-y divide-border">
            <Row label="When">
              <p>{formatDayHeading(startDay)}</p>
              <p className="text-small text-text-muted">
                {formatTimeRange(event.startAt, event.endAt)} · India time (IST)
              </p>
            </Row>
            {event.muhurthamAt && (
              <Row label="Muhurtham">
                {formatTimeFrom(event.startAt, event.muhurthamAt)}
              </Row>
            )}
            <Row label="Venue">
              <p className="font-medium">{event.venue.name}</p>
              <p className="text-small whitespace-pre-line text-text-muted">
                {event.venue.address}
              </p>
              <a
                href={event.venue.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`mt-1 inline-block text-small ${linkClass}`}
              >
                Open in Google Maps
                <span aria-hidden="true"> ↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Row>
            {event.dressCode && <Row label="Dress code">{event.dressCode}</Row>}
            {event.instructions && (
              <Row label="Instructions">
                <p className="whitespace-pre-line">{event.instructions}</p>
                <p className="mt-1 text-caption text-text-muted">
                  Shown to guests on their invitation.
                </p>
              </Row>
            )}
            {event.livestreamUrl && (
              <Row label="Livestream">
                <a
                  href={event.livestreamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`text-small break-all ${linkClass}`}
                >
                  {event.livestreamUrl}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </Row>
            )}
          </dl>
        </Card>

        <HeadcountCard headcount={headcount} className="max-w-3xl" />

        {event.uploadUrl && (
          <UploadQrCard
            eventId={event.id}
            eventName={event.name}
            uploadUrl={event.uploadUrl}
            className="max-w-3xl"
          />
        )}

        <Card
          title="Tasks"
          className="max-w-3xl"
          aside={
            tasks.length > 0
              ? `${completed} of ${tasks.length} completed`
              : undefined
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <ButtonLink href={`/tasks/new?eventId=${event.id}`}>
                Add task
              </ButtonLink>
              {tasks.length > 0 && (
                <Link
                  href={`/tasks?eventId=${event.id}`}
                  className={`text-small ${linkClass}`}
                >
                  Filter in Tasks →
                </Link>
              )}
            </div>
          }
        >
          {tasks.length === 0 ? (
            <EmptyState
              title={`No tasks for ${event.name} yet`}
              description="Add what needs doing, such as booking the decorator, and assign it to someone."
            />
          ) : (
            <TaskList
              tasks={tasks}
              today={todayInKolkata()}
              showEvent={false}
            />
          )}
        </Card>

        <Card
          title="Expenses"
          className="max-w-3xl"
          aside={
            expenses.length > 0 ? (
              <span>
                {formatRupees(spentPaise)} spent
                {pendingPaise > 0 && (
                  <span className="text-warning">
                    {" "}
                    · {formatRupees(pendingPaise)} pending
                  </span>
                )}
              </span>
            ) : undefined
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <ButtonLink
                href={`/expenses/new?eventId=${event.id}`}
                variant="secondary"
              >
                Add expense
              </ButtonLink>
              {expenses.length > 0 && (
                <Link
                  href={`/expenses?eventId=${event.id}`}
                  className={`text-small ${linkClass}`}
                >
                  Filter in Expenses →
                </Link>
              )}
            </div>
          }
        >
          {expenses.length === 0 ? (
            <EmptyState
              title={`No expenses for ${event.name} yet`}
              description="Record advances, balances still due and anything else spent."
            />
          ) : (
            <ExpenseList
              expenses={expenses}
              today={todayInKolkata()}
              showEvent={false}
            />
          )}
        </Card>

        <Card title="Find nearby" className="max-w-3xl">
          <p className="mb-4 text-small wrap-anywhere text-text-muted">
            Search Google Maps for a caterer, decorator or any other service
            near {event.venue.name}, then save the one you choose under Vendors.
          </p>
          <FindNearby
            events={[
              {
                id: event.id,
                name: event.name,
                venue: { name: event.venue.name, address: event.venue.address },
              },
            ]}
          />
        </Card>

        {can(ctx.role, "events.delete") && (
          <div className="max-w-3xl">
            <DeleteEventButton eventId={event.id} name={event.name} />
          </div>
        )}
      </main>
    </>
  );
}
