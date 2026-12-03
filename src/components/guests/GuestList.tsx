"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/ButtonLink";
import { postJson } from "@/lib/api-client";
import { formatPhone } from "@/lib/format";
import {
  INVITE_STATUS_LABELS,
  INVITE_STATUS_TONES,
  SIDE_LABELS,
} from "@/lib/guest-labels";
import type { GuestView } from "@/modules/guests";

const fieldClass =
  "h-11 min-w-0 rounded-control border border-border bg-surface px-3 text-body text-text focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent";

const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
const households = (n: number) => (n === 1 ? "1 household" : `${n} households`);

/**
 * The guest list's rows, with PRD "Bulk select guests to invite to an event
 * or remove them from it" (API Design `POST /guests/bulk-events`).
 */
export function GuestList({
  guests,
  events,
  canBulkSend = false,
}: {
  guests: GuestView[];
  events: { id: string; name: string }[];
  /** Admins email invitations and reminders to the selected (decision 83). */
  canBulkSend?: boolean;
}) {
  const router = useRouter();
  const eventFieldId = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [eventId, setEventId] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const allOnPage = guests.length > 0 && selected.length === guests.length;

  function toggle(id: string, on: boolean) {
    setSelected((current) =>
      on ? [...current, id] : current.filter((other) => other !== id),
    );
    setMessage(null);
  }

  async function apply(change: "add" | "remove") {
    if (!eventId) {
      setProblem("Choose an event first.");
      document.getElementById(eventFieldId)?.focus();
      return;
    }
    setPending(true);
    setProblem(null);
    setMessage(null);
    try {
      const result = await postJson<{ updated: number; skipped: number }>(
        "/api/v1/guests/bulk-events",
        { guestIds: selected, [change]: [eventId] },
      );
      const name = events.find((event) => event.id === eventId)?.name ?? "";
      const done =
        change === "add"
          ? `Invited ${households(result.updated)} to ${name}.`
          : `Took ${households(result.updated)} off ${name}.`;
      setMessage(
        result.skipped > 0
          ? `${done} ${households(result.skipped)} kept it: it's their only event.`
          : done,
      );
      setSelected([]);
      router.refresh();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function send(type: "INVITE" | "REMINDER") {
    setPending(true);
    setProblem(null);
    setMessage(null);
    try {
      const result = await postJson<{
        queued: number;
        withoutEmail: number;
        skipped: number;
      }>("/api/v1/invitations/bulk", { type, guestIds: selected });
      const what = type === "INVITE" ? "invitation" : "reminder";
      const parts = [
        result.queued > 0
          ? `Emailing ${result.queued} ${what}${result.queued === 1 ? "" : "s"}.`
          : `No ${what}s to email.`,
        result.withoutEmail > 0 &&
          `${households(result.withoutEmail)} without email: share on WhatsApp from their page.`,
        result.skipped > 0 &&
          `${households(result.skipped)} skipped: not invited yet, already answered, or reminded in the last 3 days.`,
      ];
      setMessage(parts.filter(Boolean).join(" "));
      setSelected([]);
      router.refresh();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-3 text-small text-text">
          <input
            type="checkbox"
            checked={allOnPage}
            onChange={(event) => {
              setSelected(event.target.checked ? guests.map((g) => g.id) : []);
              setMessage(null);
            }}
            className="size-5 accent-accent"
          />
          Select all on this page
        </label>
        <p role="status" aria-live="polite" className="text-small text-success">
          {message}
        </p>
      </div>

      {selected.length > 0 && (
        <div
          role="group"
          aria-label="Actions for the selected households"
          className="flex flex-col gap-3 rounded-control border border-accent/30 bg-accent-tint p-3 sm:flex-row sm:flex-wrap sm:items-center"
        >
          <span className="text-small font-medium text-text">
            {households(selected.length)} selected
          </span>
          <label htmlFor={eventFieldId} className="sr-only">
            Event
          </label>
          <select
            id={eventFieldId}
            value={eventId}
            onChange={(event) => {
              setEventId(event.target.value);
              setProblem(null);
            }}
            className={`${fieldClass} sm:w-56`}
          >
            <option value="">Choose an event</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => apply("add")}
              className={buttonClass()}
            >
              Invite to event
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => apply("remove")}
              className={buttonClass("secondary")}
            >
              Take off event
            </button>
          </div>
          {canBulkSend && (
            <div className="flex flex-wrap gap-2 sm:basis-full">
              <button
                type="button"
                disabled={pending}
                onClick={() => send("INVITE")}
                className={buttonClass("secondary")}
              >
                Email invitations
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => send("REMINDER")}
                className={buttonClass("secondary")}
              >
                Email reminders
              </button>
            </div>
          )}
          {problem && (
            <p role="alert" className="text-small text-danger">
              {problem}
            </p>
          )}
        </div>
      )}

      <ul className="divide-y divide-border">
        {guests.map((guest) => (
          <li key={guest.id} className="flex items-start gap-3 py-3">
            <input
              type="checkbox"
              aria-label={`Select ${guest.name}`}
              checked={selected.includes(guest.id)}
              onChange={(event) => toggle(guest.id, event.target.checked)}
              className="mt-3 size-5 shrink-0 accent-accent"
            />
            <Link
              href={`/guests/${guest.id}`}
              className="-mx-1 flex min-w-0 flex-1 flex-col gap-1 rounded-control px-1 py-2 hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent sm:flex-row sm:items-start sm:justify-between sm:gap-4"
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="block font-medium text-text">
                  {guest.name}
                </span>
                <span className="block text-small text-text-muted">
                  {SIDE_LABELS[guest.side]} · {people(guest.allowedCount)} ·{" "}
                  <span className="whitespace-nowrap">
                    {formatPhone(guest.phone)}
                  </span>
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {guest.invitedEvents.length === 0 ? (
                    <Badge tone="warning">No events</Badge>
                  ) : (
                    guest.invitedEvents.map((event) => (
                      <Badge key={event.id}>{event.name}</Badge>
                    ))
                  )}
                </span>
              </span>
              <span className="shrink-0">
                <Badge tone={INVITE_STATUS_TONES[guest.inviteStatus]}>
                  {INVITE_STATUS_LABELS[guest.inviteStatus]}
                </Badge>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
