"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { buttonClass } from "@/components/ui/ButtonLink";
import { postJson } from "@/lib/api-client";

type Kind = "INVITE" | "REMINDER";

/**
 * Opens WhatsApp with the message the server writes. The window opens on
 * the click itself, so browsers don't block it as a pop-up, and is pointed
 * at WhatsApp once the link arrives (or closed if it fails).
 */
export async function openWhatsapp(guestId: string, kind: Kind) {
  const win = window.open("", "_blank");
  try {
    const { url } = await postJson<{ url: string }>(
      `/api/v1/guests/${guestId}/whatsapp`,
      { type: kind },
    );
    if (win) {
      win.opener = null;
      win.location.href = url;
    } else {
      window.location.href = url;
    }
  } catch (error) {
    win?.close();
    throw error;
  }
}

/**
 * Sending one household its invitation or a reminder (PRD "Sending
 * invitations"; Admin, Manager): by email when it has one, or WhatsApp
 * with the message typed in. Reminders appear once it's been invited and
 * still has events to answer (decision 83).
 */
export function SendInvitation({
  guestId,
  name,
  hasEmail,
  invited,
  pending,
  hasEvents,
  sentByEmail,
  sentByWhatsapp,
}: {
  guestId: string;
  name: string;
  hasEmail: boolean;
  /** Sent or opened already. */
  invited: boolean;
  /** Some invited event has no answer yet. */
  pending: boolean;
  hasEvents: boolean;
  sentByEmail: boolean;
  sentByWhatsapp: boolean;
}) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(action: string, work: () => Promise<string>) {
    setPendingAction(action);
    setProblem(null);
    setMessage(null);
    try {
      setMessage(await work());
      router.refresh();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  const email = (kind: Kind) =>
    run(`email-${kind}`, async () => {
      await postJson(
        `/api/v1/guests/${guestId}/${kind === "INVITE" ? "invite" : "remind"}`,
        {},
      );
      return kind === "INVITE"
        ? `Invitation emailed to ${name}.`
        : `Reminder emailed to ${name}.`;
    });

  const whatsapp = (kind: Kind) =>
    run(`whatsapp-${kind}`, async () => {
      await openWhatsapp(guestId, kind);
      return "WhatsApp opened with the message typed in. Press Send there.";
    });

  if (!hasEvents) {
    return (
      <p className="text-small text-warning">
        Invite them to an event first, so their invitation has something to
        show.
      </p>
    );
  }

  const busy = pendingAction !== null;
  const label = (action: string, idle: string) =>
    pendingAction === action ? "Opening…" : idle;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {hasEmail && (
          <button
            type="button"
            disabled={busy}
            aria-busy={pendingAction === "email-INVITE"}
            onClick={() => email("INVITE")}
            className={buttonClass(sentByEmail ? "secondary" : "primary")}
          >
            {pendingAction === "email-INVITE"
              ? "Sending…"
              : sentByEmail
                ? "Email the invitation again"
                : "Email the invitation"}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          aria-busy={pendingAction === "whatsapp-INVITE"}
          onClick={() => whatsapp("INVITE")}
          className={buttonClass(
            hasEmail || sentByWhatsapp ? "secondary" : "primary",
          )}
        >
          {label(
            "whatsapp-INVITE",
            sentByWhatsapp ? "Share on WhatsApp again" : "Share on WhatsApp",
          )}
        </button>
      </div>

      {invited && pending && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <span className="text-small text-text-muted">
            No answer yet? Send a reminder:
          </span>
          {hasEmail && (
            <button
              type="button"
              disabled={busy}
              onClick={() => email("REMINDER")}
              className={buttonClass("secondary")}
            >
              {pendingAction === "email-REMINDER"
                ? "Sending…"
                : "Remind by email"}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => whatsapp("REMINDER")}
            className={buttonClass("secondary")}
          >
            {label("whatsapp-REMINDER", "Remind on WhatsApp")}
          </button>
        </div>
      )}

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
