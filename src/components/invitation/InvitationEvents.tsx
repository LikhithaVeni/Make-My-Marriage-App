"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { ApiError, putJson } from "@/lib/api-client";
import {
  formatDate,
  formatDayHeading,
  formatTimeFrom,
  formatTimeRange,
  kolkataDateOf,
} from "@/lib/format";
import type { InvitationView } from "@/modules/invitations";

type Event = InvitationView["events"][number];
type Answer = { status: "ATTENDING" | "NOT_ATTENDING"; count: number };

const card = "rounded-card border border-border bg-surface";
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

function Details({ event }: { event: Event }) {
  const day = kolkataDateOf(event.startAt);
  return (
    <>
      <h2 className="font-display text-heading wrap-anywhere text-text">
        {event.name}
      </h2>
      <dl className="mt-3 flex flex-col gap-2 text-small text-text-muted">
        <div className="flex gap-2">
          <dt className="sr-only">When</dt>
          <Icon name="clock" className="mt-0.5 size-4.5" />
          <dd>
            {formatDayHeading(day)}
            <br />
            {formatTimeRange(event.startAt, event.endAt)}
            {event.muhurthamAt && (
              <span className="block">
                Muhurtham at {formatTimeFrom(event.startAt, event.muhurthamAt)}
              </span>
            )}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="sr-only">Where</dt>
          <Icon name="pin" className="mt-0.5 size-4.5" />
          <dd className="min-w-0 wrap-anywhere">
            <span className="block text-text">{event.venue.name}</span>
            <span className="block">{event.venue.address}</span>
            <a
              href={event.venue.mapUrl}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              className="mt-1 inline-flex min-h-11 items-center rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
            >
              Directions ↗<span className="sr-only"> (opens Google Maps)</span>
            </a>
          </dd>
        </div>
        {event.dressCode && (
          <div className="flex items-center gap-2 self-start rounded-control border border-border bg-bg px-3 py-1.5">
            <dt className="sr-only">Dress code</dt>
            <Icon name="dress" className="size-4" />
            <dd className="wrap-anywhere">Dress code: {event.dressCode}</dd>
          </div>
        )}
      </dl>
      {event.instructions && (
        <p className="mt-4 text-small wrap-anywhere whitespace-pre-line text-text">
          {event.instructions}
        </p>
      )}
    </>
  );
}

const choiceClass = (on: boolean) =>
  `min-h-11 rounded-control px-3 text-small font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${
    on
      ? "bg-accent text-surface"
      : "border border-border bg-surface text-text-muted hover:text-text"
  }`;
const stepClass =
  "flex size-11 items-center justify-center rounded-control border border-border bg-surface text-heading text-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40";

/**
 * The household's events, each with "Will your family attend?" (PRD key
 * flow F6, the Stitch "personal invitation" design; decision 87):
 * Attending or Not attending and how many, saved together. Read-only after
 * the RSVP cutoff, and for organisers looking at a preview.
 */
export function InvitationEvents({
  token,
  events,
  allowedCount,
  rsvpOpen,
  rsvpEditableUntil,
  preview,
}: {
  token: string;
  events: Event[];
  allowedCount: number;
  rsvpOpen: boolean;
  rsvpEditableUntil: string | null;
  preview: boolean;
}) {
  const router = useRouter();
  const saved = new Map<string, Answer>(
    events.flatMap((event) =>
      event.rsvp.status === "PENDING"
        ? []
        : [
            [
              event.id,
              { status: event.rsvp.status, count: event.rsvp.count ?? 0 },
            ] as const,
          ],
    ),
  );
  const [answers, setAnswers] = useState(() => new Map(saved));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const editable = rsvpOpen && !preview;
  const changed = [...answers.entries()].filter(([id, answer]) => {
    const before = saved.get(id);
    return (
      !before ||
      before.status !== answer.status ||
      before.count !== answer.count
    );
  });
  const answered = events.filter((event) => answers.has(event.id)).length;

  function choose(event: Event, status: Answer["status"]) {
    setAnswers((current) => {
      const next = new Map(current);
      const before = current.get(event.id) ?? saved.get(event.id);
      next.set(event.id, {
        status,
        count:
          status === "NOT_ATTENDING"
            ? 0
            : before && before.count > 0
              ? before.count
              : allowedCount,
      });
      return next;
    });
    setMessage(null);
    setProblem(null);
  }

  function step(event: Event, by: number) {
    setAnswers((current) => {
      const answer = current.get(event.id);
      if (!answer) return current;
      const next = new Map(current);
      next.set(event.id, {
        ...answer,
        count: Math.min(allowedCount, Math.max(1, answer.count + by)),
      });
      return next;
    });
    setMessage(null);
  }

  async function save() {
    setPending(true);
    setProblem(null);
    setMessage(null);
    try {
      await putJson(`/api/v1/public/i/${token}/rsvp`, {
        responses: changed.map(([eventId, answer]) => ({
          eventId,
          ...answer,
        })),
      });
      setMessage(
        answered === events.length
          ? "Thank you! Your answers are saved. You can change them here until the RSVP closes."
          : "Saved. Please answer the other events too when you know.",
      );
      router.refresh();
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status > 0 && error.status < 500
          ? error.message
          : "Couldn't save your answers. Check your connection and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  if (events.length === 0) {
    return (
      <p className={`p-5 text-center text-text-muted ${card}`}>
        Your events will appear here soon.
      </p>
    );
  }

  return (
    <section aria-label="Your events" className="flex flex-col gap-5">
      {!rsvpOpen && (
        <p role="status" className={`p-4 text-small text-text-muted ${card}`}>
          Answers closed on {formatDate(rsvpEditableUntil!, "long")}. To change
          yours, please call the family.
        </p>
      )}
      {events.map((event) => {
        const answer = answers.get(event.id);
        return (
          <article key={event.id} className={`p-5 sm:p-6 ${card}`}>
            <Details event={event} />
            <div
              role="group"
              aria-label={`Will your family attend ${event.name}?`}
              className="mt-5 flex flex-col gap-3 rounded-control border border-border bg-bg p-4"
            >
              <p className="text-small font-medium text-text">
                Will your family attend?
              </p>
              {editable ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={answer?.status === "ATTENDING"}
                    onClick={() => choose(event, "ATTENDING")}
                    className={choiceClass(answer?.status === "ATTENDING")}
                  >
                    Attending
                  </button>
                  <button
                    type="button"
                    aria-pressed={answer?.status === "NOT_ATTENDING"}
                    onClick={() => choose(event, "NOT_ATTENDING")}
                    className={choiceClass(answer?.status === "NOT_ATTENDING")}
                  >
                    Not attending
                  </button>
                </div>
              ) : (
                <p className="text-small text-text-muted">
                  {!answer
                    ? preview
                      ? "Not answered yet. The household answers here."
                      : "Not answered."
                    : answer.status === "ATTENDING"
                      ? `Attending, ${people(answer.count)}`
                      : "Not attending"}
                </p>
              )}
              {editable &&
                answer?.status === "ATTENDING" &&
                allowedCount > 1 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-small text-text-muted">
                      Coming:{" "}
                      <strong className="text-text">{answer.count}</strong> of{" "}
                      {allowedCount}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`One fewer for ${event.name}`}
                        disabled={answer.count <= 1}
                        onClick={() => step(event, -1)}
                        className={stepClass}
                      >
                        −
                      </button>
                      <span
                        aria-live="polite"
                        className="w-6 text-center font-medium text-text"
                      >
                        {answer.count}
                      </span>
                      <button
                        type="button"
                        aria-label={`One more for ${event.name}`}
                        disabled={answer.count >= allowedCount}
                        onClick={() => step(event, 1)}
                        className={stepClass}
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}
            </div>
          </article>
        );
      })}

      {editable && (
        <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-bg px-4 py-3">
          <div className="flex items-center justify-between gap-3 text-caption text-text-muted">
            <span>
              {answered} of {events.length}{" "}
              {events.length === 1 ? "event" : "events"} answered
            </span>
            {rsvpEditableUntil && (
              <span>Open until {formatDate(rsvpEditableUntil, "long")}</span>
            )}
          </div>
          <button
            type="button"
            disabled={pending || changed.length === 0}
            aria-busy={pending}
            onClick={save}
            className="min-h-11 rounded-control bg-accent px-6 font-medium text-surface hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending
              ? "Saving…"
              : changed.length === 0
                ? answered > 0
                  ? "Answers saved"
                  : "Choose your answers above"
                : "Save my answers"}
          </button>
          <p
            role="status"
            aria-live="polite"
            className="text-small text-success"
          >
            {message}
          </p>
          {problem && (
            <p role="alert" className="text-small text-danger">
              {problem}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
