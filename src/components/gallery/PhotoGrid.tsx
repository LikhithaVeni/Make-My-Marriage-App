"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { buttonClass } from "@/components/ui/ButtonLink";
import { problemMessage } from "@/components/members/problem-message";
import { ApiError, deleteJson, getJson } from "@/lib/api-client";
import { formatDate, formatTime, kolkataDateOf } from "@/lib/format";
import type { PhotoView } from "@/modules/gallery";

const smallButton =
  "inline-flex min-h-11 items-center rounded-control px-3 text-small font-medium focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-70";

/** "15 Dec 2026, 10:30 pm" in India time. */
function uploadedAt(instant: string): string {
  return `${formatDate(kolkataDateOf(instant))}, ${formatTime(instant)}`;
}

/**
 * An album's photos as a grid of thumbnails, newest first, 60 at a time.
 * Tapping one opens it full size with Download and, where allowed, Delete
 * (PRD "Photo gallery": organisers view and download; Admins delete).
 * The page gives it a new key when the album changes, which starts it over.
 */
export function PhotoGrid({
  initial,
  nextCursor: firstCursor,
  query,
}: {
  initial: PhotoView[];
  nextCursor: string | null;
  /** `eventId` (or `unsorted`) and `album`, for loading more. */
  query: string;
}) {
  const router = useRouter();
  const [photos, setPhotos] = useState(initial);
  const [cursor, setCursor] = useState(firstCursor);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  async function loadMore() {
    if (!cursor) return;
    setLoading(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/v1/photos?${query}&cursor=${cursor}`, {
        headers: { Accept: "application/json" },
      });
      const body = (await response.json()) as {
        data?: PhotoView[];
        page?: { nextCursor: string | null };
      };
      if (!response.ok || !body.data) throw new Error("load failed");
      setPhotos((shown) => [...shown, ...body.data!]);
      setCursor(body.page?.nextCursor ?? null);
    } catch {
      setProblem("Couldn't load more photos. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-2 lg:grid-cols-6">
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              className="block aspect-square w-full overflow-hidden rounded-control bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {/* Signed R2 links change every hour; next/image would cache
                  and resize them for nothing (they're already thumbnails). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.thumbUrl}
                alt={`Photo by ${photo.uploader.name}, ${uploadedAt(photo.createdAt)}`}
                loading="lazy"
                className="size-full object-cover"
              />
            </button>
          </li>
        ))}
      </ul>
      {cursor && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loading}
          className={`${buttonClass("secondary")} self-center`}
        >
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
      {problem && (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
      {open !== null && photos[open] && (
        <PhotoViewer
          key={photos[open].id}
          photo={photos[open]}
          position={`${open + 1} of ${photos.length}${cursor ? "+" : ""}`}
          onPrevious={open > 0 ? () => setOpen(open - 1) : undefined}
          onNext={
            open < photos.length - 1 ? () => setOpen(open + 1) : undefined
          }
          onClose={() => setOpen(null)}
          onDeleted={() => {
            setPhotos((shown) => shown.filter((_, i) => i !== open));
            setOpen(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** One photo full size, in a dialog. */
function PhotoViewer({
  photo,
  position,
  onPrevious,
  onNext,
  onClose,
  onDeleted,
}: {
  photo: PhotoView;
  position: string;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // The full-size link is signed on demand, for an hour.
  useEffect(() => {
    let current = true;
    getJson<{ url: string }>(`/api/v1/photos/${photo.id}/download`)
      .then((link) => current && setUrl(link.url))
      .catch(
        (error) =>
          current &&
          setProblem(
            error instanceof ApiError && error.code === "NOT_FOUND"
              ? "This photo was deleted."
              : problemMessage(error),
          ),
      );
    return () => {
      current = false;
    };
  }, [photo.id]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") onPrevious?.();
      if (event.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [onPrevious, onNext]);

  async function remove() {
    setDeleting(true);
    setProblem(null);
    try {
      await deleteJson(`/api/v1/photos/${photo.id}`);
      onDeleted();
    } catch (error) {
      setProblem(problemMessage(error));
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Photo"
      onClose={onClose}
      className="m-auto max-h-dvh w-full max-w-4xl bg-transparent p-2 backdrop:bg-text/85 sm:p-4"
    >
      <div className="flex flex-col gap-3 rounded-card bg-surface p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-small text-text-muted">{position}</p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className={`${smallButton} text-text`}
          >
            Close
          </button>
        </div>
        <div className="flex min-h-48 items-center justify-center rounded-control bg-bg">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt={`Photo by ${photo.uploader.name}`}
              width={photo.width}
              height={photo.height}
              className="max-h-[70dvh] w-auto max-w-full object-contain"
            />
          ) : (
            !problem && <p className="text-small text-text-muted">Loading…</p>
          )}
        </div>
        <p className="text-small text-text-muted">
          Uploaded by{" "}
          <span className="font-medium text-text">{photo.uploader.name}</span>{" "}
          on {uploadedAt(photo.createdAt)}
        </p>
        {problem && (
          <p role="alert" className="text-small text-danger">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrevious}
            disabled={!onPrevious}
            className={`${smallButton} text-accent disabled:invisible`}
          >
            ← Previous
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!onNext}
            className={`${smallButton} text-accent disabled:invisible`}
          >
            Next →
          </button>
          <span className="flex-1" />
          {url && (
            <a href={url} className={buttonClass("secondary")}>
              Download
            </a>
          )}
          {photo.canDelete &&
            (confirming ? (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={remove}
                  disabled={deleting}
                  className={`${smallButton} bg-danger text-surface`}
                >
                  {deleting ? "Deleting…" : "Yes, delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={deleting}
                  className={`${smallButton} text-text`}
                >
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className={`${smallButton} text-text-muted hover:text-danger`}
              >
                Delete
              </button>
            ))}
        </div>
      </div>
    </dialog>
  );
}
