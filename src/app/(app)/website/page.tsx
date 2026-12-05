import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TopBar } from "@/components/layout/TopBar";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { WebsiteSettings } from "@/components/website/WebsiteSettings";
import { formatDate } from "@/lib/format";
import { readSession } from "@/lib/session";
import { publicEventsOf } from "@/modules/events";
import { whatsappUrl } from "@/modules/invitations";
import { getWedding } from "@/modules/wedding";
import { getPublicEnv } from "@/platform/public-env";

export const metadata: Metadata = {
  title: "Website · Make My Marriage",
};

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:gap-6">
      <dt className="shrink-0 text-small text-text-muted sm:w-32">{label}</dt>
      <dd className="min-w-0 wrap-anywhere text-text">{children}</dd>
    </div>
  );
}

/**
 * PRD "Wedding website" and key flow F9 (decision 86): publish, choose
 * whether events are listed, and share the link. Admins change it;
 * Managers see it and share it (API Design: website "Read, edit | Read").
 * The words come from Wedding settings.
 */
export default async function WebsitePage() {
  const session = await readSession();
  const role = session?.result.role;
  if (!session?.context.weddingId || (role !== "ADMIN" && role !== "MANAGER")) {
    redirect("/dashboard");
  }
  const ctx = { weddingId: session.context.weddingId };
  const [wedding, events] = await Promise.all([
    getWedding(ctx),
    publicEventsOf(ctx),
  ]);
  const canEdit = role === "ADMIN";
  const url = `${getPublicEnv().appUrl}/w/${wedding.slug}`;
  const share = whatsappUrl(
    null,
    `${wedding.brideName} & ${wedding.groomName} ${wedding.tagline} on ${formatDate(wedding.date, "long")} in ${wedding.city}.\n\n${url}`,
  );

  return (
    <>
      <TopBar title="Website" />
      <main className="flex flex-1 flex-col gap-6 p-4 md:p-8">
        <Card title="Wedding website" className="max-w-3xl">
          <WebsiteSettings
            published={wedding.website.published}
            showEventsPublicly={wedding.website.showEventsPublicly}
            url={url}
            whatsappUrl={share}
            canEdit={canEdit}
          />
        </Card>

        <Card
          title="What visitors see"
          className="max-w-3xl"
          aside={
            canEdit ? (
              <ButtonLink href="/settings/wedding" variant="secondary">
                Edit the words
              </ButtonLink>
            ) : undefined
          }
        >
          <dl className="divide-y divide-border">
            <Row label="Couple">
              {wedding.brideName} &amp; {wedding.groomName}
            </Row>
            <Row label="Tagline">{wedding.tagline}</Row>
            <Row label="When and where">
              {formatDate(wedding.date, "long")} · {wedding.city}
            </Row>
            <Row label="Description">
              {wedding.description ? (
                <p className="whitespace-pre-line">{wedding.description}</p>
              ) : (
                <span className="text-text-muted">
                  None yet{canEdit && ": add a few lines in Wedding settings"}
                </span>
              )}
            </Row>
            <Row label="Events">
              {!wedding.website.showEventsPublicly ? (
                <span className="text-text-muted">Not shown</span>
              ) : events.length === 0 ? (
                <span className="text-text-muted">
                  None yet: add events and they&apos;ll appear here
                </span>
              ) : (
                `${events.length} ${events.length === 1 ? "event" : "events"}, names and dates only`
              )}
            </Row>
          </dl>
          <p className="mt-4 text-small text-text-muted">
            The cover photo comes with photo uploads, and the livestream with
            the livestream feature.
          </p>
        </Card>
      </main>
    </>
  );
}
