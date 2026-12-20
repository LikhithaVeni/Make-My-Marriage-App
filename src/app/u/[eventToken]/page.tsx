import type { Metadata } from "next";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { PhotoUploader } from "@/components/gallery/PhotoUploader";
import { Icon } from "@/components/ui/Icon";
import {
  QR_PHOTOS_PER_HOUR,
  type QrUploadPage,
  qrUploadPage,
} from "@/modules/gallery";
import { AppError } from "@/platform/errors";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";

export const metadata: Metadata = {
  title: "Share your photos · WedHub",
  // Anyone with the QR code can upload: never indexed, and the link isn't
  // passed on to other sites.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** A short page for a QR code that can't be used. */
function Notice({ title, children }: { title: string; children: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <h1 className="font-display text-heading text-text">{title}</h1>
      <p className="text-text-muted">{children}</p>
    </main>
  );
}

function UploadPage({ page, token }: { page: QrUploadPage; token: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-6 px-4 pt-10 pb-12">
      <header className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent-tint text-accent">
          <Icon name="gallery" className="size-7" />
        </span>
        <p className="text-small font-medium tracking-wider text-text-muted uppercase">
          {page.weddingTitle}
        </p>
        <h1 className="font-display text-title wrap-anywhere text-accent">
          Share your photos from {page.eventName}
        </h1>
        <p className="text-text-muted">
          Add the photos you took. They go straight to the family&apos;s private
          album for this event.
        </p>
      </header>

      <section
        aria-label="Upload photos"
        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-sm"
      >
        <PhotoUploader qrToken={token} label="Choose photos" />
        <ul className="flex flex-col gap-1 text-small text-text-muted">
          <li>
            Photos only, up to 10 MB each. They&apos;re resized on your phone
            first.
          </li>
          <li>Up to {QR_PHOTOS_PER_HOUR} photos an hour from one phone.</li>
          <li>Keep this page open until it says your photos were added.</li>
        </ul>
      </section>

      <p className="text-center text-small text-text-muted">
        Only the family can see these photos. If you have a personal invitation
        link, open it to see the album.
      </p>

      <footer className="mt-auto text-center text-caption text-text-muted">
        by WedHub
      </footer>
    </main>
  );
}

/**
 * The upload-only page an event's QR code opens (PRD F7 step 1; System
 * Design "Guest and QR access"): no login and no viewing; photos go to that
 * event's guest album.
 */
export default async function EventUploadPage({
  params,
}: PageProps<"/u/[eventToken]">) {
  const { eventToken } = await params;
  let page: QrUploadPage | null;
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(await headers())}`,
      PUBLIC_RATE_LIMIT,
    );
    page = await qrUploadPage(eventToken);
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AppError && err.code === "RATE_LIMITED") {
      return (
        <Notice title="Please wait a minute">
          This page was opened many times in a short while. Try again in a
          minute.
        </Notice>
      );
    }
    throw err;
  }
  if (!page) {
    return (
      <Notice title="This QR code isn't valid any more">
        The family may have printed a new one. Please scan the latest QR code at
        the venue, or ask the family for it.
      </Notice>
    );
  }
  return <UploadPage page={page} token={eventToken} />;
}
