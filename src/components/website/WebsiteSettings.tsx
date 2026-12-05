"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/ButtonLink";
import { patchJson } from "@/lib/api-client";

const actionClass =
  "min-h-11 rounded-control px-3 text-small font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-70";

/**
 * The wedding website's switches and link (PRD "Wedding website", key flow
 * F9; decision 86): Admins publish or unpublish and choose whether events
 * are listed; everyone can copy the link or share it on WhatsApp.
 */
export function WebsiteSettings({
  published,
  showEventsPublicly,
  url,
  whatsappUrl,
  canEdit,
}: {
  published: boolean;
  showEventsPublicly: boolean;
  url: string;
  /** wa.me with the link typed in. */
  whatsappUrl: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Shown at once; put back if saving fails.
  const [showEvents, setShowEvents] = useState(showEventsPublicly);

  async function save(change: {
    published?: boolean;
    showEventsPublicly?: boolean;
  }) {
    setPending(true);
    setProblem(null);
    if (change.showEventsPublicly !== undefined) {
      setShowEvents(change.showEventsPublicly);
    }
    try {
      await patchJson("/api/v1/wedding/website", change);
      router.refresh();
    } catch (error) {
      if (change.showEventsPublicly !== undefined) {
        setShowEvents(!change.showEventsPublicly);
      }
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem("Couldn't copy; select the link and copy it instead.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 font-medium text-text">
            Website
            <Badge tone={published ? "success" : "neutral"}>
              {published ? "Published" : "Not published"}
            </Badge>
          </p>
          <p className="text-small text-text-muted">
            {published
              ? "Anyone with the link can see it."
              : "Visitors see “coming soon”. Personal invitation links work either way."}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={pending}
            aria-busy={pending}
            onClick={() => save({ published: !published })}
            className={`shrink-0 ${buttonClass(published ? "secondary" : "primary")}`}
          >
            {published ? "Unpublish" : "Publish website"}
          </button>
        )}
      </div>

      <label
        className={`flex items-start gap-3 rounded-control border border-border p-3 ${canEdit ? "cursor-pointer hover:bg-accent-tint" : ""}`}
      >
        <input
          type="checkbox"
          checked={showEvents}
          disabled={!canEdit || pending}
          onChange={(event) =>
            save({ showEventsPublicly: event.target.checked })
          }
          className="mt-0.5 size-5 shrink-0 accent-accent"
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium text-text">
            Show event names and dates
          </span>
          <span className="text-small text-text-muted">
            Venues, times and dress code always stay off the public website;
            invited guests see them on their personal invitation.
          </span>
        </span>
      </label>

      <div className="flex flex-col gap-2">
        <p className="text-small font-medium text-text">Link to share</p>
        <p className="rounded-control border border-border bg-bg p-3 text-small break-all text-text">
          {url}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={copy}
            className={`${actionClass} -ml-3 text-accent hover:text-accent-hover`}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${actionClass} inline-flex items-center text-accent hover:text-accent-hover`}
          >
            Share on WhatsApp
            <span aria-hidden="true">&nbsp;↗</span>
          </a>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`${actionClass} inline-flex items-center text-text-muted hover:text-text`}
          >
            {published ? "Open website" : "Preview website"}
            <span aria-hidden="true">&nbsp;↗</span>
          </a>
        </div>
        <p role="status" aria-live="polite" className="sr-only">
          {copied ? "Link copied" : ""}
        </p>
      </div>

      {problem && (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
