"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { buttonClass } from "@/components/ui/ButtonLink";
import { problemMessage } from "@/components/members/problem-message";
import { postJson } from "@/lib/api-client";
import { preparePhoto, UnreadablePhotoError } from "@/lib/photo-resize";
import type { CompleteResult, ReservedUpload } from "@/modules/gallery";

// System Design "Upload flow": batches of up to 20, up to 3 files at a time
// straight to R2, retrying failed ones; then one call to confirm the batch.
const BATCH = 20;
const AT_ONCE = 3;
const TRIES = 3;

interface Prepared {
  name: string;
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

interface Outcome {
  added: number;
  failed: { name: string; reason: string }[];
}

async function putFile(url: string, type: string, body: Blob): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": type },
        body,
      });
      if (response.ok) return;
      // A refused link (expired or wrong type) won't work on a retry.
      if (response.status === 403) throw new Error("refused");
    } catch (error) {
      if (attempt >= TRIES || (error as Error).message === "refused") {
        throw error;
      }
    }
    if (attempt >= TRIES) throw new Error("failed");
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
}

/** Runs `work` on every item, `limit` at a time. */
async function inPool<T>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await work(items[next++]!);
    }),
  );
}

/** An organiser adding to an album, or a guest using an event QR code. */
type Target = { eventId: string; album: "GUEST" | "PRO" } | { qrToken: string };

/** Where to reserve and confirm, and what else the reserve call needs. */
function endpointsOf(target: Target) {
  if ("qrToken" in target) {
    const base = `/api/v1/public/u/${encodeURIComponent(target.qrToken)}/uploads`;
    return { reserve: base, complete: `${base}/complete`, fields: {} };
  }
  return {
    reserve: "/api/v1/photos/uploads",
    complete: "/api/v1/photos/complete",
    fields: { eventId: target.eventId, album: target.album },
  };
}

/**
 * "Add photos" for one event album (PRD "Photo gallery"), also used by the
 * QR upload page (PRD F7): the browser shrinks each photo, uploads it
 * straight to storage and confirms it; the page then shows it.
 */
export function PhotoUploader({
  label = "Add photos",
  ...target
}: Target & { label?: string }) {
  const { reserve, complete, fields } = endpointsOf(target as Target);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [problem, setProblem] = useState<string | null>(null);
  const busy = progress !== undefined;

  // Leaving mid-upload loses the rest: ask first.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function upload(files: File[]) {
    setOutcome(undefined);
    setProblem(null);
    const result: Outcome = { added: 0, failed: [] };
    let done = 0;
    setProgress({ done, total: files.length });
    const tick = () => setProgress({ done: ++done, total: files.length });

    try {
      for (let start = 0; start < files.length; start += BATCH) {
        const prepared: Prepared[] = [];
        for (const file of files.slice(start, start + BATCH)) {
          try {
            prepared.push({ name: file.name, ...(await preparePhoto(file)) });
          } catch (error) {
            result.failed.push({
              name: file.name,
              reason:
                error instanceof UnreadablePhotoError
                  ? "not a photo this browser can read (for iPhone HEIC photos, choose “Most Compatible” in Camera settings, or share as JPEG)"
                  : "couldn't be prepared",
            });
            tick();
          }
        }
        if (prepared.length === 0) continue;

        const { uploads } = await postJson<{ uploads: ReservedUpload[] }>(
          reserve,
          {
            ...fields,
            files: prepared.map((photo, i) => ({
              clientId: String(i),
              contentType: "image/jpeg",
              bytes: photo.full.size,
              thumbBytes: photo.thumb.size,
              width: photo.width,
              height: photo.height,
            })),
          },
        );

        const sent: string[] = [];
        await inPool(uploads, AT_ONCE, async (upload) => {
          const photo = prepared[Number(upload.clientId)]!;
          try {
            await putFile(
              upload.putUrl,
              upload.headers["Content-Type"],
              photo.full,
            );
            await putFile(
              upload.thumbPutUrl,
              upload.thumbHeaders["Content-Type"],
              photo.thumb,
            );
            sent.push(upload.photoId);
          } catch {
            result.failed.push({
              name: photo.name,
              reason: "the upload didn't go through",
            });
            tick();
          }
        });
        if (sent.length === 0) continue;

        const confirmed = await postJson<CompleteResult>(complete, {
          photoIds: sent,
        });
        for (const upload of uploads) {
          if (!sent.includes(upload.photoId)) continue;
          const name = prepared[Number(upload.clientId)]!.name;
          if (confirmed.ready.includes(upload.photoId)) {
            result.added++;
          } else {
            result.failed.push({
              name,
              reason: confirmed.rejected.includes(upload.photoId)
                ? "it's bigger than 10 MB"
                : "the upload didn't finish",
            });
          }
          tick();
        }
      }
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setProgress(undefined);
      setOutcome(result);
      if (input.current) input.current.value = "";
      if (result.added > 0) router.refresh();
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <label
        className={`${buttonClass("primary")} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-70`}
      >
        {busy ? "Uploading…" : label}
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          className="sr-only"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length > 0) void upload(files);
          }}
        />
      </label>
      <div aria-live="polite" className="text-small">
        {progress && (
          <p className="text-text-muted">
            Uploading {Math.min(progress.done + 1, progress.total)} of{" "}
            {progress.total}… Keep this page open.
          </p>
        )}
        {outcome && !busy && (
          <>
            {outcome.added > 0 && (
              <p className="text-success">
                {outcome.added === 1
                  ? "1 photo added."
                  : `${outcome.added} photos added.`}
              </p>
            )}
            {outcome.failed.length > 0 && (
              <div className="text-danger">
                <p>
                  {outcome.failed.length === 1
                    ? "1 photo wasn't added:"
                    : `${outcome.failed.length} photos weren't added:`}
                </p>
                <ul className="list-disc pl-5">
                  {outcome.failed.map((failure, i) => (
                    <li key={i} className="wrap-anywhere">
                      {failure.name}: {failure.reason}.
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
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
