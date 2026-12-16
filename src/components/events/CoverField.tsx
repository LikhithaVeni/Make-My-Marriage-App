"use client";

import { useEffect, useId, useRef } from "react";

import { AlbumCover } from "@/components/gallery/AlbumCover";
import { buttonClass } from "@/components/ui/ButtonLink";

/** What happens to the cover when the form is saved. */
export type CoverChoice =
  | { kind: "keep" }
  | { kind: "photo"; file: File; previewUrl: string }
  | { kind: "default" };

const linkButton =
  "inline-flex min-h-11 items-center rounded-control px-3 text-small font-medium text-text-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent";

/**
 * The event's cover in the add and edit forms (decision 94): a preview of
 * the gallery album cover with the event's name in the middle, a photo to
 * choose, or the default floral frame. Nothing is uploaded until the form is
 * saved.
 */
export function CoverField({
  title,
  savedUrl,
  value,
  onChange,
}: {
  /** The event's name as typed so far. */
  title: string;
  /** The event's current cover photo; null when it uses the frame. */
  savedUrl: string | null;
  value: CoverChoice;
  onChange: (choice: CoverChoice) => void;
}) {
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  const previewUrl = value.kind === "photo" ? value.previewUrl : null;
  const shownUrl =
    value.kind === "photo"
      ? value.previewUrl
      : value.kind === "keep"
        ? savedUrl
        : null;

  // The chosen photo's preview link is freed when it's replaced or the form
  // closes.
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-small font-medium text-text">
        Cover photo (optional)
      </legend>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
        <AlbumCover
          title={title || "Event name"}
          photoUrl={shownUrl}
          sizes="112px"
          className="w-28 shrink-0 rounded-control border border-border"
        />
        <div className="flex min-w-0 flex-col gap-2">
          <p id={hintId} className="text-small text-text-muted">
            Shown on the event&apos;s photo album, with its name in the middle.
            Without a photo, the album uses this floral frame.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`${buttonClass("secondary")} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent`}
            >
              {shownUrl ? "Change cover photo" : "Choose cover photo"}
              <input
                ref={input}
                type="file"
                accept="image/*"
                aria-describedby={hintId}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (input.current) input.current.value = "";
                  if (!file) return;
                  onChange({
                    kind: "photo",
                    file,
                    previewUrl: URL.createObjectURL(file),
                  });
                }}
              />
            </label>
            {shownUrl && (
              <button
                type="button"
                className={linkButton}
                onClick={() =>
                  onChange(savedUrl ? { kind: "default" } : { kind: "keep" })
                }
              >
                Use the default cover
              </button>
            )}
          </div>
        </div>
      </div>
    </fieldset>
  );
}
