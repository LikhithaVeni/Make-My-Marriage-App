import Link from "next/link";

import { AlbumCover } from "@/components/gallery/AlbumCover";
import { Card, CardLink } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import type { AlbumSummary } from "@/modules/gallery";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * The dashboard's Gallery card (decision 104): the first three event albums
 * with their covers and photo counts, each opening its album.
 */
export function GalleryCard({
  albums,
  className,
}: {
  albums: AlbumSummary[];
  className?: string;
}) {
  const shown = albums.filter((album) => album.eventId !== null).slice(0, 3);
  const photos = albums.reduce(
    (sum, album) => sum + album.guestCount + album.proCount,
    0,
  );

  return (
    <Card
      title="Gallery"
      className={className}
      aside={<Icon name="gallery" />}
      footer={<CardLink label="Open gallery" href="/gallery" available />}
    >
      {shown.length === 0 ? (
        <EmptyState
          title="No albums yet"
          description="Each event gets its own album for guest and photographer photos."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-small text-text-muted">
            {photos === 0
              ? "Albums are ready; no photos yet."
              : `${plural(photos, "photo")} across ${plural(albums.length, "album")}.`}
          </p>
          <ul className="grid grid-cols-3 gap-2">
            {shown.map((album) => (
              <li key={album.eventId} className="min-w-0">
                <Link
                  href={`/gallery/${album.eventId}`}
                  className="group flex flex-col gap-1 rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <AlbumCover
                    photoUrl={album.coverUrl}
                    sizes="120px"
                    className="rounded-control"
                  />
                  <span className="truncate text-caption font-medium text-accent group-hover:text-accent-hover">
                    {album.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
