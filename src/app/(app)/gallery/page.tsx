import type { Metadata } from "next";
import Link from "next/link";

import { AlbumCover } from "@/components/gallery/AlbumCover";
import { TopBar } from "@/components/layout/TopBar";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { cardSurface } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { photoAlbums } from "@/modules/gallery";

import { can, galleryContext } from "./gallery-access";

export const metadata: Metadata = {
  title: "Gallery · WedHub",
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/**
 * PRD "Photo gallery": an album per event, guest and professional photos
 * kept separate, in schedule order; Unsorted holds photos of deleted events.
 */
export default async function GalleryPage() {
  const ctx = await galleryContext("gallery.albums");
  const albums = await photoAlbums(ctx);

  return (
    <>
      <TopBar title="Gallery" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        {albums.length === 0 ? (
          <section className={`p-6 ${cardSurface}`}>
            <EmptyState
              title="No albums yet"
              description="Each event gets its own album. Add the events first, then their photos here."
            >
              {can(ctx.role, "gallery.uploadGuest") && (
                <ButtonLink href="/events">Go to events</ButtonLink>
              )}
            </EmptyState>
          </section>
        ) : (
          <>
            <p className="text-text-muted">
              An album per event, guest photos and the photographer&apos;s kept
              separate. Only your family and invited guests can see them.
            </p>
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {albums.map((album, index) => (
                <li key={album.eventId ?? "unsorted"}>
                  <Link
                    href={`/gallery/${album.eventId ?? "unsorted"}`}
                    className={`group flex h-full flex-col overflow-hidden ${cardSurface} hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
                  >
                    {/* The album's cover, seen before it's opened:
                        the floral frame with the event's name, or its own
                        cover photo (decision 94). */}
                    <AlbumCover
                      title={album.name}
                      photoUrl={album.coverUrl}
                      sizes="(min-width: 1024px) 16vw, (min-width: 640px) 25vw, 33vw"
                      priority={index < 6}
                    />
                    <div className="flex flex-col gap-0.5 p-2 sm:p-3">
                      <span className="text-small font-medium wrap-anywhere text-accent group-hover:text-accent-hover">
                        {album.name}
                      </span>
                      <span className="text-caption text-text-muted">
                        {album.guestCount + album.proCount === 0
                          ? "No photos yet"
                          : plural(album.guestCount + album.proCount, "photo")}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
