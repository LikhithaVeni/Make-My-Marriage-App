import { ReplaceQrButton } from "@/components/events/ReplaceQrButton";
import { buttonClass } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";

/**
 * The event's photo upload QR code for Admins (PRD "Share QR codes": print
 * one per event for the venue). Guests who scan it add photos to the event's
 * guest album without logging in; they can't see the album.
 */
export function UploadQrCard({
  eventId,
  eventName,
  uploadUrl,
  className = "",
}: {
  eventId: string;
  eventName: string;
  uploadUrl: string;
  className?: string;
}) {
  const qr = `/api/v1/events/${eventId}/qr`;
  // A new code after "Replace" is a new image, not the cached old one.
  const version = encodeURIComponent(uploadUrl.slice(-10));
  return (
    <Card
      title="Photo upload QR code"
      className={className}
      aside="Admins only"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        {/* eslint-disable-next-line @next/next/no-img-element -- an SVG from our own API, sized by CSS */}
        <img
          src={`${qr}?format=svg&v=${version}`}
          alt={`QR code that opens the photo upload page for ${eventName}`}
          width={176}
          height={176}
          className="size-44 shrink-0 self-center rounded-control border border-border bg-surface p-1 sm:self-start"
        />
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-small text-text-muted">
            Print it for the venue. Guests scan it to add their photos to the
            guest album of {eventName}, with no login. They can&apos;t see the
            album from it.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`${qr}?format=png&download=1`}
              download
              className={buttonClass("primary")}
            >
              Download PNG
            </a>
            <a
              href={`${qr}?format=svg&download=1`}
              download
              className={buttonClass("secondary")}
            >
              Download SVG
            </a>
          </div>
          <div className="flex min-w-0 items-center gap-2 rounded-control border border-border bg-bg px-3 py-2">
            <span
              className="min-w-0 flex-1 truncate text-small text-text"
              title={uploadUrl}
            >
              {uploadUrl}
            </span>
            <CopyButton text={uploadUrl} />
          </div>
          <ReplaceQrButton eventId={eventId} />
        </div>
      </div>
    </Card>
  );
}
