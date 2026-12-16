import type { Metadata } from "next";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import Image from "next/image";
import { cache } from "react";

import {
  kolam,
  redWeaveStyle,
  TraditionalBackdrop,
} from "@/components/brand/TraditionalBackdrop";
import { Monogram } from "@/components/brand/Monogram";
import { AlbumCover } from "@/components/gallery/AlbumCover";
import { Icon } from "@/components/ui/Icon";
import { formatDate, formatDayHeading } from "@/lib/format";
import { readSession } from "@/lib/session";
import { publicWebsite, type WebsiteView } from "@/modules/invitations";
import { AppError } from "@/platform/errors";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";

type Loaded =
  | { kind: "site"; website: WebsiteView }
  | { kind: "missing" }
  | { kind: "busy" };

/** One lookup per visit, shared by the title and the page. */
const load = cache(async (slug: string): Promise<Loaded> => {
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(await headers())}`,
      PUBLIC_RATE_LIMIT,
    );
    const session = await readSession();
    const website = await publicWebsite(slug, {
      weddingId: session?.context.weddingId ?? null,
    });
    return website ? { kind: "site", website } : { kind: "missing" };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AppError && err.code === "RATE_LIMITED") {
      return { kind: "busy" };
    }
    throw err;
  }
});

export async function generateMetadata({
  params,
}: PageProps<"/w/[slug]">): Promise<Metadata> {
  const loaded = await load((await params).slug);
  const title =
    loaded.kind !== "site"
      ? "WedHub"
      : loaded.website.published
        ? `${loaded.website.brideName} & ${loaded.website.groomName} · ${loaded.website.title}`
        : loaded.website.title;
  // A family's page, shared by link: not for search engines (decision 85).
  return { title, robots: { index: false, follow: false } };
}

/** Ivory cards that sit on the lotus backdrop. */
const card = "rounded-card border border-bg/60 bg-bg/95 shadow-lg";
/** Ivory text on the maroon backdrop, lifted off its lighter patches. */
const onBackdrop = "text-bg [text-shadow:0_1px_8px_rgb(0_0_0/0.35)]";

/** Every website page sits on the traditional backdrop (decision 98). */
function Backdrop({ children }: { children: React.ReactNode }) {
  return <TraditionalBackdrop>{children}</TraditionalBackdrop>;
}

/** A thin gold rule with a dot, like the line work on the backdrop. */
function Flourish() {
  return (
    <span aria-hidden="true" className="flex items-center gap-2">
      <span className="h-px w-14 bg-marigold/80" />
      <span className="size-1.5 rotate-45 bg-marigold" />
      <span className="h-px w-14 bg-marigold/80" />
    </span>
  );
}

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <Backdrop>
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center px-4 py-12">
        <div
          className={`flex flex-col items-center gap-3 p-6 text-center ${card}`}
        >
          <h1 className="font-display text-heading wrap-anywhere text-accent">
            {title}
          </h1>
          <p className="text-text-muted">{children}</p>
        </div>
      </main>
    </Backdrop>
  );
}

function Website({
  website,
}: {
  website: Extract<WebsiteView, { published: true }>;
}) {
  return (
    <Backdrop>
      {/* The content sits on the red woven panel, framed by the corner
          ornaments, as in the owner's design. */}
      <main
        style={redWeaveStyle}
        className="relative isolate mx-3 my-16 flex max-w-2xl flex-col gap-8 overflow-hidden rounded-card border border-marigold/50 bg-kumkum px-4 pt-10 pb-12 shadow-xl sm:mx-auto sm:my-20 sm:px-8"
      >
        {/* The kolam on the panel's edges, as in the owner's design. */}
        <Image
          src={kolam}
          alt=""
          unoptimized
          priority
          className="absolute top-28 left-0 -z-10 h-auto w-[min(18vw,120px)] -scale-x-100"
        />
        <Image
          src={kolam}
          alt=""
          unoptimized
          className="absolute right-0 bottom-28 -z-10 h-auto w-[min(18vw,120px)]"
        />
        {website.preview && (
          <p
            role="status"
            className="rounded-control border border-warning/40 bg-surface p-3 text-small text-warning"
          >
            Preview: the website isn&apos;t published yet, so visitors see
            &ldquo;coming soon&rdquo;. Only the wedding&apos;s organisers see
            this.
          </p>
        )}

        <header className="flex flex-col items-center gap-4 text-center">
          <span className="rounded-full bg-bg p-1.5 shadow-lg">
            <Monogram initials={website.monogram} size="lg" />
          </span>
          <Flourish />
          <h1
            className={`flex flex-col items-center font-script text-script wrap-anywhere ${onBackdrop}`}
          >
            <span>{website.brideName}</span>{" "}
            <span className="text-title">&amp;</span>{" "}
            <span>{website.groomName}</span>
          </h1>
          <p className={`max-w-md wrap-anywhere ${onBackdrop}`}>
            {website.tagline}
          </p>
          <p className="inline-flex items-center gap-2 rounded-full bg-bg/95 px-4 py-1.5 text-small font-medium text-accent shadow-lg">
            <Icon name="calendar" className="size-4" />
            {formatDate(website.date, "long")} · {website.city}
          </p>
          <Flourish />
        </header>

        {website.description && (
          <section
            aria-label="About the wedding"
            className={`p-5 text-center sm:p-8 ${card}`}
          >
            <h2 className="font-script text-title wrap-anywhere text-accent">
              {website.title}
            </h2>
            <p className="mt-3 wrap-anywhere whitespace-pre-line text-text">
              {website.description}
            </p>
          </section>
        )}

        {website.events && website.events.length > 0 && (
          <section
            aria-labelledby="events-title"
            className="flex flex-col items-center gap-4"
          >
            <h2
              id="events-title"
              className={`font-script text-title ${onBackdrop}`}
            >
              Celebrations
            </h2>
            <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {website.events.map((event, index) => (
                <li
                  key={`${event.name}-${index}`}
                  className={`flex flex-col overflow-hidden ${card}`}
                >
                  {/* Each event's album cover (decision 94). */}
                  <AlbumCover
                    photoUrl={event.coverUrl}
                    sizes="(min-width: 640px) 210px, 45vw"
                    priority={index < 2}
                  />
                  <div className="flex flex-col gap-0.5 p-2.5 text-center">
                    <h3 className="font-script text-heading wrap-anywhere text-accent">
                      {event.name}
                    </h3>
                    <p className="text-small text-text-muted">
                      {formatDayHeading(event.date)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <p className={`text-center text-small ${onBackdrop}`}>
              Invited guests find times and venues on their personal invitation.
            </p>
          </section>
        )}

        <footer
          className={`mt-4 flex flex-col items-center gap-1 text-center text-caption ${onBackdrop}`}
        >
          <Flourish />
          <p className="mt-2 wrap-anywhere">{website.title}</p>
          <p>by WedHub</p>
        </footer>
      </main>
    </Backdrop>
  );
}

/**
 * The public wedding website `/w/<slug>` (PRD "Wedding website", key flow
 * F9; decision 85): names, title, tagline, date, city, description and,
 * when an Admin lists them, event names and dates. No venues or times:
 * those are only on each household's personal invitation. Unpublished, it
 * says "coming soon"; personal links keep working.
 */
export default async function WeddingWebsitePage({
  params,
}: PageProps<"/w/[slug]">) {
  const loaded = await load((await params).slug);
  if (loaded.kind === "busy") {
    return (
      <Notice title="Please wait a minute">
        This page was opened many times in a short while. Try again in a minute.
      </Notice>
    );
  }
  if (loaded.kind === "missing") {
    return (
      <Notice title="There's no wedding at this address">
        Check the link you were sent; the address may have changed.
      </Notice>
    );
  }
  const { website } = loaded;
  if (!website.published) {
    return (
      <Notice title={website.title}>
        The wedding website is coming soon. If you were sent a personal
        invitation link, it already works.
      </Notice>
    );
  }
  return <Website website={website} />;
}
