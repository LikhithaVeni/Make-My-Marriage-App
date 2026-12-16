import Image from "next/image";

import frame from "../../../public/brand/event-cover-frame.jpg";

interface AlbumCoverProps {
  /** The event's name, or the couple's names on the website. */
  title: string;
  /** Short lines under the title, e.g. the date. */
  lines?: string[];
  /** A signed link to the album's own cover photo; the frame otherwise. */
  photoUrl?: string | null;
  /** `sizes` for the frame image, for the width the cover is shown at. */
  sizes: string;
  /** Load at once (the first cover on a page). */
  priority?: boolean;
  /** "h1" on the website, where the cover is the page's heading. */
  as?: "h1" | "h2" | "h3" | "p";
  className?: string;
}

/**
 * An event album's cover in the gallery (decision 94): the owner's floral
 * frame with the event's name in the open middle, or the album's own cover
 * photo with the name over it. Always 2:3, like the frame; the text scales
 * with the cover's width (container units), so it reads on a small card and
 * on the website alike.
 */
export function AlbumCover({
  title,
  lines = [],
  photoUrl,
  sizes,
  priority = false,
  as: Title = "p",
  className,
}: AlbumCoverProps) {
  return (
    <div
      className={`@container relative aspect-[2/3] overflow-hidden bg-bg ${className ?? ""}`}
    >
      {photoUrl ? (
        <>
          {/* A signed R2 link that changes hourly; next/image adds nothing. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-text/10 via-text/45 to-text/10"
          />
        </>
      ) : (
        <Image
          src={frame}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          placeholder="blur"
          className="object-cover"
        />
      )}
      {/* The frame's open space: clear of the garlands, lamps and flowers. */}
      <div className="absolute inset-x-[16%] top-[17%] bottom-[34%] flex flex-col items-center justify-center gap-[2cqw] text-center">
        <span
          aria-hidden="true"
          className={`h-px w-[18cqw] ${photoUrl ? "bg-surface/80" : "bg-marigold-deep/70"}`}
        />
        <Title
          className={`font-script text-[19cqw] leading-[1.1] wrap-anywhere ${
            photoUrl
              ? "text-surface [text-shadow:0_1px_6px_rgb(0_0_0/0.45)]"
              : "text-accent"
          }`}
        >
          {title}
        </Title>
        {lines.map((line) => (
          <span
            key={line}
            className={`text-[4.6cqw] leading-snug font-medium wrap-anywhere ${
              photoUrl
                ? "text-surface [text-shadow:0_1px_4px_rgb(0_0_0/0.5)]"
                : "text-text-muted"
            }`}
          >
            {line}
          </span>
        ))}
        <span
          aria-hidden="true"
          className={`h-px w-[18cqw] ${photoUrl ? "bg-surface/80" : "bg-marigold-deep/70"}`}
        />
      </div>
    </div>
  );
}
