"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { postJson } from "@/lib/api-client";

const actionClass =
  "min-h-11 rounded-control px-3 text-small font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-70";

/**
 * Replace the event's upload QR code (Admin; API Design `POST
 * /events/{id}/upload-token`), after a warning: printed copies of the old
 * one stop working.
 */
export function ReplaceQrButton({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function replace() {
    setPending(true);
    setProblem(null);
    try {
      await postJson(`/api/v1/events/${eventId}/upload-token`, {});
      setAsking(false);
      setDone(true);
      router.refresh();
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {asking ? (
        <div
          role="group"
          aria-label="Replace the QR code"
          className="flex flex-col gap-2 rounded-control border border-warning/40 bg-surface p-3"
        >
          <p className="text-small text-text">
            The QR code and link change, and printed copies of the old one stop
            working. Photos already added stay.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={replace}
              disabled={pending}
              className={`${actionClass} bg-danger text-surface`}
            >
              {pending ? "Replacing…" : "Replace QR code"}
            </button>
            <button
              type="button"
              onClick={() => setAsking(false)}
              disabled={pending}
              className={`${actionClass} text-text-muted hover:bg-bg`}
            >
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDone(false);
            setAsking(true);
          }}
          className={`${actionClass} -ml-3 text-danger hover:bg-bg`}
        >
          Replace QR code…
        </button>
      )}
      <div aria-live="polite" className="text-small">
        {done && (
          <p className="text-success">
            New QR code ready. Download and print it again.
          </p>
        )}
        {problem && (
          <p role="alert" className="text-danger">
            {problem}
          </p>
        )}
      </div>
    </div>
  );
}
