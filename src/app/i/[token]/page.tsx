import type { Metadata } from "next";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { Monogram } from "@/components/brand/Monogram";
import { InvitationEvents } from "@/components/invitation/InvitationEvents";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/format";
import { readSession } from "@/lib/session";
import { type InvitationView, openInvitation } from "@/modules/invitations";
import { AppError } from "@/platform/errors";
import {
  clientIp,
  enforceRateLimit,
  PUBLIC_RATE_LIMIT,
} from "@/platform/rate-limit";

export const metadata: Metadata = {
  title: "Your invitation · Make My Marriage",
  // A household's private page: never indexed, and the link (the only
  // credential) isn't passed on to sites it links to.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const card = "rounded-card border border-border bg-surface";

const seats = (n: number) => `${n} ${n === 1 ? "seat" : "seats"} reserved`;

/** A short page for a link that can't be shown, in the invitation's style. */
function Notice({ title, children }: { title: string; children: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <h1 className="font-display text-heading text-text">{title}</h1>
      <p className="text-text-muted">{children}</p>
    </main>
  );
}

function Invitation({
  invitation,
  token,
}: {
  invitation: InvitationView;
  token: string;
}) {
  const { household, wedding, events } = invitation;
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 pt-8 pb-12">
      {invitation.preview && (
        <p
          role="status"
          className="rounded-control border border-warning/40 bg-surface p-3 text-small text-warning"
        >
          Preview: this is what {household.name} sees. Your visit isn&apos;t
          counted as them opening it, and only they can answer.
        </p>
      )}

      <header className="flex flex-col items-center gap-3 text-center">
        <Monogram initials={wedding.monogram} />
        <h1 className="font-display text-title wrap-anywhere text-text">
          Dear {household.name},
        </h1>
        <p className="wrap-anywhere text-text-muted">
          {wedding.brideName} &amp; {wedding.groomName} {wedding.tagline}
        </p>
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1 text-small font-medium text-text-muted">
          <Icon name="calendar" className="size-4 text-accent" />
          {formatDate(wedding.date, "long")} · {wedding.city}
        </p>
        <span aria-hidden="true" className="mt-2 h-px w-20 bg-border" />
      </header>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 p-4 ${card}`}
      >
        <p className="flex items-center gap-2.5 text-small font-medium text-text">
          <Icon name="mail" className="size-5 text-accent" />
          Private invitation · {seats(household.allowedCount)}
        </p>
        <Badge>Household link</Badge>
      </div>

      {wedding.description && (
        <p
          className={`p-5 wrap-anywhere whitespace-pre-line text-text ${card}`}
        >
          {wedding.description}
        </p>
      )}

      <InvitationEvents
        token={token}
        events={events}
        allowedCount={household.allowedCount}
        rsvpOpen={invitation.rsvpOpen}
        rsvpEditableUntil={invitation.rsvpEditableUntil}
        preview={invitation.preview}
      />

      <footer className="mt-4 text-center text-caption text-text-muted">
        <p className="wrap-anywhere">{wedding.title}</p>
        <p>by Make My Marriage</p>
      </footer>
    </main>
  );
}

/**
 * A household's invitation (PRD "Invitation page", key flow F6 step 1;
 * decision 82): the greeting, the couple, and only the events this
 * household is invited to. No login: the link is the credential. RSVP,
 * the gallery and the livestream join later steps.
 */
export default async function InvitationPage({
  params,
}: PageProps<"/i/[token]">) {
  const { token } = await params;
  let invitation: InvitationView | null;
  try {
    await enforceRateLimit(
      `public:ip:${clientIp(await headers())}`,
      PUBLIC_RATE_LIMIT,
    );
    const session = await readSession();
    invitation = await openInvitation(token, {
      weddingId: session?.context.weddingId ?? null,
    });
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
  if (!invitation) {
    return (
      <Notice title="This invitation link isn't valid">
        It may have been replaced by a newer link. Please ask the family who
        invited you to send it again.
      </Notice>
    );
  }
  return <Invitation invitation={invitation} token={token} />;
}
