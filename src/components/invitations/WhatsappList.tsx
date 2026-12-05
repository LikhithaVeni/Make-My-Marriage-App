"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { openWhatsapp } from "@/components/guests/SendInvitation";
import { problemMessage } from "@/components/members/problem-message";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/ButtonLink";
import { formatPhone } from "@/lib/format";
import {
  INVITE_STATUS_LABELS,
  INVITE_STATUS_TONES,
  type GuestInviteStatus,
} from "@/lib/guest-labels";

export interface WhatsappRow {
  id: string;
  name: string;
  phone: string;
  inviteStatus: GuestInviteStatus;
  /** Invited, with an event still to answer: a reminder fits. */
  canRemind: boolean;
}

/**
 * PRD "Households without email appear in a 'Send via WhatsApp' list
 * instead of being skipped": one tap opens WhatsApp with their invitation
 * (or a reminder) typed in; the organiser presses Send.
 */
export function WhatsappList({ rows }: { rows: WhatsappRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(
    null,
  );

  async function share(row: WhatsappRow, kind: "INVITE" | "REMINDER") {
    setBusy(`${row.id}:${kind}`);
    setProblem(null);
    try {
      await openWhatsapp(row.id, kind);
      router.refresh();
    } catch (error) {
      setProblem({ id: row.id, text: problemMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className="divide-y divide-border">
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 wrap-anywhere">
            <Link
              href={`/guests/${row.id}`}
              className="rounded-control font-medium text-text hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              {row.name}
            </Link>
            <p className="flex flex-wrap items-center gap-2 text-small text-text-muted">
              <span className="whitespace-nowrap">
                {formatPhone(row.phone)}
              </span>
              <Badge tone={INVITE_STATUS_TONES[row.inviteStatus]}>
                {INVITE_STATUS_LABELS[row.inviteStatus]}
              </Badge>
            </p>
            {problem?.id === row.id && (
              <p role="alert" className="mt-1 text-small text-danger">
                {problem.text}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => share(row, "INVITE")}
              aria-label={`Share the invitation with ${row.name} on WhatsApp`}
              className={buttonClass(
                row.inviteStatus === "NOT_SENT" ? "primary" : "secondary",
              )}
            >
              {busy === `${row.id}:INVITE`
                ? "Opening…"
                : row.inviteStatus === "NOT_SENT"
                  ? "Share on WhatsApp"
                  : "Share again"}
            </button>
            {row.canRemind && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => share(row, "REMINDER")}
                aria-label={`Remind ${row.name} on WhatsApp`}
                className={buttonClass("secondary")}
              >
                {busy === `${row.id}:REMINDER` ? "Opening…" : "Remind"}
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
