"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { problemMessage } from "@/components/members/problem-message";
import { buttonClass } from "@/components/ui/ButtonLink";
import {
  CoverUploadError,
  resetEventCover,
  uploadEventCover,
} from "@/lib/event-cover-upload";

const linkButton =
  "inline-flex min-h-11 items-center rounded-control px-3 text-small font-medium text-text-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-70";

/**
 * Change an event album's cover in the gallery (decision 94): the chosen
 * photo is shrunk on the phone, sent straight to storage and then saved as
 * the cover; or go back to the default floral frame.
 */
export function CoverPicker({
  eventId,
  hasPhoto,
}: {
  eventId: string;
  hasPhoto: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "reset" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(kind: "upload" | "reset", action: () => Promise<void>) {
    setBusy(kind);
    setProblem(null);
    try {
      await action();
      router.refresh();
    } catch (error) {
      setProblem(
        error instanceof CoverUploadError
          ? error.message
          : problemMessage(error),
      );
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label
          className={`${buttonClass("secondary")} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-70`}
        >
          {busy === "upload"
            ? "Uploading…"
            : hasPhoto
              ? "Change cover photo"
              : "Add cover photo"}
          <input
            ref={input}
            type="file"
            accept="image/*"
            disabled={busy !== null}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file)
                void run("upload", () => uploadEventCover(eventId, file));
            }}
          />
        </label>
        {hasPhoto && (
          <button
            type="button"
            onClick={() => void run("reset", () => resetEventCover(eventId))}
            disabled={busy !== null}
            className={linkButton}
          >
            {busy === "reset" ? "Changing…" : "Use the default cover"}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
