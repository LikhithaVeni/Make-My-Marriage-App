"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { buttonClass } from "@/components/ui/ButtonLink";
import { postJson } from "@/lib/api-client";
import { SIDE_LABELS } from "@/lib/guest-labels";

type Kind = "INVITE" | "REMINDER";

const fieldClass =
  "mt-1.5 h-11 w-full rounded-control border border-border bg-surface px-3 text-body text-text focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent";

const households = (n: number) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? "household" : "households"}`;

const CHOICES: Record<Kind, { title: string; help: string; button: string }> = {
  INVITE: {
    title: "Invitations to households not sent yet",
    help: "Each household with an email gets its personal link.",
    button: "Email invitations",
  },
  REMINDER: {
    title: "Reminders to households that haven't answered",
    help: "Only to households already invited, at most once every 3 days each.",
    button: "Email reminders",
  },
};

/**
 * PRD "Sending invitations": Admins email "all not-yet-invited" or remind
 * "everyone who hasn't RSVP'd", optionally one side or one event's
 * households (API Design `POST /invitations/bulk`; decision 84). A second
 * press confirms, since emails can't be taken back.
 */
export function BulkSend({
  events,
}: {
  events: { id: string; name: string }[];
}) {
  const router = useRouter();
  const sideId = useId();
  const eventId = useId();
  const [side, setSide] = useState("");
  const [event, setEvent] = useState("");
  const [confirming, setConfirming] = useState<Kind | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(type: Kind) {
    setPending(true);
    setProblem(null);
    setMessage(null);
    try {
      const result = await postJson<{
        matched: number;
        queued: number;
        withoutEmail: number;
        skipped: number;
      }>("/api/v1/invitations/bulk", {
        type,
        filter: {
          ...(side && { side }),
          ...(event && { eventId: event }),
          ...(type === "INVITE" && { inviteStatus: "NOT_SENT" }),
        },
      });
      const what = type === "INVITE" ? "invitations" : "reminders";
      setMessage(
        [
          result.queued > 0
            ? `Emailing ${what} to ${households(result.queued)}.`
            : `No ${what} to email.`,
          result.withoutEmail > 0 &&
            `${households(result.withoutEmail)} have no email: they're in the WhatsApp list below.`,
          result.skipped > 0 &&
            `${households(result.skipped)} skipped: not invited yet, already answered, or reminded in the last 3 days.`,
        ]
          .filter(Boolean)
          .join(" "),
      );
      router.refresh();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
      setConfirming(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={sideId} className="text-small font-medium text-text">
            Side
          </label>
          <select
            id={sideId}
            value={side}
            onChange={(e) => setSide(e.target.value)}
            className={fieldClass}
          >
            <option value="">Both sides</option>
            <option value="BRIDE">{SIDE_LABELS.BRIDE}</option>
            <option value="GROOM">{SIDE_LABELS.GROOM}</option>
          </select>
        </div>
        <div>
          <label htmlFor={eventId} className="text-small font-medium text-text">
            Invited to
          </label>
          <select
            id={eventId}
            value={event}
            onChange={(e) => setEvent(e.target.value)}
            className={fieldClass}
          >
            <option value="">Any event</option>
            {events.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {(["INVITE", "REMINDER"] as const).map((type) => (
        <div
          key={type}
          className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="font-medium text-text">{CHOICES[type].title}</p>
            <p className="text-small text-text-muted">{CHOICES[type].help}</p>
          </div>
          {confirming === type ? (
            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                aria-busy={pending}
                onClick={() => send(type)}
                className={buttonClass()}
              >
                {pending ? "Sending…" : "Yes, send now"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirming(null)}
                className={buttonClass("secondary")}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setConfirming(type);
                setMessage(null);
              }}
              className={`shrink-0 ${buttonClass("secondary")}`}
            >
              {CHOICES[type].button}
            </button>
          )}
        </div>
      ))}

      <p role="status" aria-live="polite" className="text-small text-success">
        {message}
      </p>
      {problem && (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
