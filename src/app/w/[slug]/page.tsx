import type { Metadata } from "next";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";

import { Monogram } from "@/components/brand/Monogram";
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
      ? "Make My Marriage"
      : loaded.website.published
        ? `${loaded.website.brideName} & ${loaded.website.groomName} · ${loaded.website.title}`
        : loaded.website.title;
  // A family's page, shared by link: not for search engines (decision 85).
  return { title, robots: { index: false, follow: false } };
}

const card = "rounded-card border border-border bg-surface";

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <h1 className="font-display text-heading wrap-anywhere text-text">
        {title}
      </h1>
      <p className="text-text-muted">{children}</p>
    </main>
  );
}

function Website({
  website,
}: {
  website: Extract<WebsiteView, { published: true }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-10 pb-12">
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

      <header className="flex flex-col items-center gap-3 text-center">
        <Monogram initials={website.monogram} size="lg" />
        <h1 className="font-display text-title wrap-anywhere text-text sm:text-display">
          {website.brideName} &amp; {website.groomName}
        </h1>
        <p className="wrap-anywhere text-text-muted">{website.tagline}</p>
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1 text-small font-medium text-text-muted">
          <Icon name="calendar" className="size-4 text-accent" />
          {formatDate(website.date, "long")} · {website.city}
        </p>
        <span aria-hidden="true" className="mt-2 h-px w-20 bg-border" />
      </header>

      {website.description && (
        <section
          aria-label="About the wedding"
          className={`p-5 sm:p-6 ${card}`}
        >
          <h2 className="font-display text-heading wrap-anywhere text-text">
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
          className={`p-5 sm:p-6 ${card}`}
        >
          <h2 id="events-title" className="font-display text-heading text-text">
            Celebrations
          </h2>
          <ul className="mt-3 divide-y divide-border">
            {website.events.map((event, index) => (
              <li
                key={`${event.name}-${index}`}
                className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
              >
                <span className="font-medium wrap-anywhere text-text">
                  {event.name}
                </span>
                <span className="shrink-0 text-small text-text-muted">
                  {formatDayHeading(event.date)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-small text-text-muted">
            Invited guests find times and venues on their personal invitation.
          </p>
        </section>
      )}

      <footer className="mt-4 text-center text-caption text-text-muted">
        <p className="wrap-anywhere">{website.title}</p>
        <p>by Make My Marriage</p>
      </footer>
    </main>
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
