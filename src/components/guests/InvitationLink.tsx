"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { postJson } from "@/lib/api-client";

const actionClass =
  "min-h-11 rounded-control px-3 text-small font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-70";

/**
 * A household's invitation link (PRD: `/i/<token>`), with Copy and, for
 * Admins, a new link when it has been forwarded. The invitation page itself
 * comes with Invitations (decision 80).
 */
export function InvitationLink({
  guestId,
  url,
  canRenew,
}: {
  guestId: string;
  url: string;
  canRenew: boolean;
}) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem("Couldn't copy; select the link and copy it instead.");
    }
  }

  async function renew() {
    setPending(true);
    setProblem(null);
    try {
      await postJson(`/api/v1/guests/${guestId}/token`, {});
      setConfirming(false);
      router.refresh();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="rounded-control border border-border bg-bg px-3 py-2 text-small break-all text-text">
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
        {canRenew &&
          (confirming ? (
            <span className="flex flex-wrap items-center gap-1 rounded-control border border-danger/30 py-1 pr-1 pl-3">
              <span className="text-small text-text">
                The old link will stop working.
              </span>
              <button
                type="button"
                onClick={renew}
                disabled={pending}
                className={`${actionClass} text-danger hover:bg-accent-tint`}
              >
                {pending ? "Making…" : "Make new link"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={pending}
                className={`${actionClass} text-text-muted hover:text-text`}
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={`${actionClass} text-text-muted hover:text-text`}
            >
              Make a new link
            </button>
          ))}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {copied ? "Link copied" : ""}
      </p>
      {problem && (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
