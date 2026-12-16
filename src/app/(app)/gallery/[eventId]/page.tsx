import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AlbumCover } from "@/components/gallery/AlbumCover";
import { CoverPicker } from "@/components/gallery/CoverPicker";
import { PhotoGrid } from "@/components/gallery/PhotoGrid";
import { PhotoUploader } from "@/components/gallery/PhotoUploader";
import { TopBar } from "@/components/layout/TopBar";
import { cardSurface } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { eventsPolicy } from "@/modules/events";
import { listPhotos, photoAlbums, type Album } from "@/modules/gallery";

import { can, galleryContext } from "../gallery-access";

export const metadata: Metadata = {
  title: "Album · WedHub",
};

const tabClass =
  "inline-flex min-h-11 items-center rounded-control px-4 text-small font-medium focus-visible:outline-2 focus-visible:outline-accent";

/**
 * One event's album (PRD "Photo gallery"): guest photos and the
 * photographer's in two tabs, newest first. Organisers view, upload and
 * download; Admins delete.
 */
export default async function AlbumPage({
  params,
  searchParams,
}: PageProps<"/gallery/[eventId]">) {
  const ctx = await galleryContext("gallery.albums");
  const { eventId } = await params;
  const album: Album = (await searchParams).album === "pro" ? "PRO" : "GUEST";

  const albums = await photoAlbums(ctx);
  const summary = albums.find((row) => (row.eventId ?? "unsorted") === eventId);
  if (!summary) notFound();

  const page = await listPhotos(ctx, { eventId, album });
  const unsorted = summary.eventId === null;
  const canUpload =
    !unsorted &&
    can(
      ctx.role,
      album === "PRO" ? "gallery.uploadPro" : "gallery.uploadGuest",
    );
  // The album cover is the event's: Admins and Managers change it.
  const canEditCover = (
    eventsPolicy["events.update"] as readonly string[]
  ).includes(ctx.role);
  const tabs = [
    { album: "GUEST", label: "Guest photos", count: summary.guestCount },
    { album: "PRO", label: "Professional", count: summary.proCount },
  ] as const;

  return (
    <>
      <TopBar title={summary.name} subtitle="Gallery" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Link
          href="/gallery"
          className="self-start rounded-control text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          ← All albums
        </Link>
        <div className="flex items-center gap-4">
          <AlbumCover
            title={summary.name}
            photoUrl={summary.coverUrl}
            sizes="96px"
            priority
            className="w-24 shrink-0 rounded-control border border-border"
          />
          {summary.eventId && canEditCover ? (
            <CoverPicker
              eventId={summary.eventId}
              hasPhoto={summary.coverUrl !== null}
            />
          ) : (
            <p className="text-small text-text-muted">
              {summary.guestCount + summary.proCount === 1
                ? "1 photo"
                : `${summary.guestCount + summary.proCount} photos`}
            </p>
          )}
        </div>
        {unsorted && (
          <p className="text-text-muted">
            Photos from events that were deleted. They stay here until an Admin
            deletes them.
          </p>
        )}
        <nav aria-label="Albums" className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <Link
              key={tab.album}
              href={`/gallery/${eventId}${tab.album === "PRO" ? "?album=pro" : ""}`}
              aria-current={tab.album === album ? "page" : undefined}
              className={`${tabClass} ${
                tab.album === album
                  ? "bg-accent text-surface"
                  : "border border-border bg-surface text-text hover:bg-accent-tint"
              }`}
            >
              {tab.label} ({tab.count})
            </Link>
          ))}
        </nav>
        {canUpload && summary.eventId && (
          <PhotoUploader eventId={summary.eventId} album={album} />
        )}
        {page.photos.length === 0 ? (
          <section className={`p-6 ${cardSurface}`}>
            <EmptyState
              title={
                album === "PRO"
                  ? "No professional photos yet"
                  : "No guest photos yet"
              }
              description={
                album === "PRO"
                  ? "The photographer's edited photos appear here."
                  : "Photos from family and guests appear here as soon as they're uploaded."
              }
            />
          </section>
        ) : (
          <PhotoGrid
            key={`${page.photos[0]?.id}-${summary.guestCount}-${summary.proCount}`}
            initial={page.photos}
            nextCursor={page.nextCursor}
            query={`eventId=${eventId}&album=${album}`}
          />
        )}
      </main>
    </>
  );
}
