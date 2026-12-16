import Image from "next/image";

import frame from "../../../public/brand/event-cover-frame.jpg";

interface AlbumCoverProps {
  /** A signed link to the album's own cover photo; the frame otherwise. */
  photoUrl?: string | null;
  /** `sizes` for the frame image, for the width the cover is shown at. */
  sizes: string;
  /** Load at once (the first cover on a page). */
  priority?: boolean;
  className?: string;
}

/**
 * An event album's cover (decision 94): the album's own cover photo, or the
 * owner's floral frame. Just the picture, always 2:3 like the frame: the
 * event's name is shown next to it, not on it. Decorative, so screen readers
 * skip it.
 */
export function AlbumCover({
  photoUrl,
  sizes,
  priority = false,
  className,
}: AlbumCoverProps) {
  return (
    <div
      aria-hidden="true"
      className={`relative aspect-[2/3] overflow-hidden bg-bg ${className ?? ""}`}
    >
      {photoUrl ? (
        // A signed R2 link that changes hourly; next/image adds nothing.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt=""
          className="absolute inset-0 size-full object-cover"
        />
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
    </div>
  );
}
