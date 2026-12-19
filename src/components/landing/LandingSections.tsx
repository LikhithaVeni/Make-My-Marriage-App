import Link from "next/link";

import { Wordmark } from "@/components/brand/Wordmark";
import { cardSurface } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";

// The landing page below the hero (decision 90): why WedHub, the features,
// how it works, what guests see, questions and the footer. Everything named
// here is in the PRD; features still being built say "Coming soon".

const section = "mx-auto max-w-6xl px-4 py-16 md:px-8 md:py-24";
const heading = "mt-3 font-display text-title text-accent md:text-display";
const linkClass =
  "rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent";

/**
 * The small uppercase line above a heading, with a gold diamond, as in the
 * app's top bar (decision 105).
 */
export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 text-caption font-semibold tracking-widest text-accent uppercase">
      <span aria-hidden="true" className="size-1.5 rotate-45 bg-marigold" />
      {children}
    </p>
  );
}

/** A short gold rule with a diamond, under section headings. */
function Flourish() {
  return (
    <span
      aria-hidden="true"
      className="mt-5 flex items-center justify-center gap-2"
    >
      <span className="h-px w-12 bg-marigold/70" />
      <span className="size-1.5 rotate-45 bg-marigold" />
      <span className="h-px w-12 bg-marigold/70" />
    </span>
  );
}

function SectionTitle({
  id,
  kicker,
  title,
  intro,
}: {
  id: string;
  kicker: string;
  title: string;
  intro?: string;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <Eyebrow>{kicker}</Eyebrow>
      <h2 id={id} className={heading}>
        {title}
      </h2>
      <Flourish />
      {intro && (
        <p className="mt-5 text-body leading-relaxed text-text-muted">
          {intro}
        </p>
      )}
    </div>
  );
}

const reasons = [
  {
    title: "One place instead of ten WhatsApp groups",
    detail:
      "Events, tasks, guests, vendors and payments live together, so nobody asks “who's handling this?” twice.",
  },
  {
    title: "The whole family plans together",
    detail:
      "Each person has their own login as Admin or Manager, and everyone sees the same up-to-date plan.",
  },
  {
    title: "Guests don't need an app",
    detail:
      "Every household gets its own link by WhatsApp or email. It opens on any phone; no account, no download.",
  },
];

export function WhyWedHub() {
  return (
    <section aria-labelledby="why-title" className={section}>
      <SectionTitle
        id="why-title"
        kicker="Why WedHub"
        title="From chaos to a perfect celebration"
        intro="An Indian wedding is five ceremonies, hundreds of guests and dozens of vendors. WedHub keeps all of it in one calm, private place."
      />
      <ul className="mt-12 grid gap-5 md:grid-cols-3">
        {reasons.map((reason, i) => (
          <li
            key={reason.title}
            className={`p-6 transition duration-200 hover:-translate-y-0.5 hover:border-marigold/60 ${cardSurface}`}
          >
            <span className="font-display text-title text-accent/80">
              0{i + 1}
            </span>
            <span
              aria-hidden="true"
              className="mt-2 block h-0.5 w-10 bg-marigold"
            />
            <h3 className="mt-4 font-display text-heading text-text">
              {reason.title}
            </h3>
            <p className="mt-2 text-small leading-relaxed text-text-muted">
              {reason.detail}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const features: {
  icon: IconName;
  title: string;
  detail: string;
  soon?: boolean;
}[] = [
  {
    icon: "calendar",
    title: "Every ceremony, one schedule",
    detail:
      "Haldi to Reception with times in India time, the muhurtham, venue and map, dress code and notes for guests.",
  },
  {
    icon: "tasks",
    title: "Tasks and reminders",
    detail:
      "Assign each job to someone with a due date; they're notified, and everyone sees what's overdue.",
  },
  {
    icon: "wallet",
    title: "Expenses and payments",
    detail:
      "Advances, balances and what's due this week, by event and category, in rupees.",
  },
  {
    icon: "store",
    title: "Vendors in one list",
    detail:
      "Caterers, decorators and photographers with their booking status, payments and a wedding-day contact list.",
  },
  {
    icon: "guests",
    title: "Guest list by household",
    detail:
      "Bride's and groom's side, how many people each, which events they're invited to. Import from Excel in minutes.",
  },
  {
    icon: "send",
    title: "Invitations by WhatsApp or email",
    detail:
      "A personal link for every household, sent one by one or all at once, with gentle reminders for those who haven't answered.",
  },
  {
    icon: "rsvp",
    title: "RSVP per event",
    detail:
      "Households answer for each ceremony and say how many are coming. Admins hear about every answer.",
  },
  {
    icon: "history",
    title: "Headcounts for the caterer",
    detail:
      "One button per event downloads who's attending as Excel or PDF, ready to send to the caterer and venue.",
  },
  {
    icon: "globe",
    title: "Your wedding website",
    detail:
      "A simple public page with the couple, the date and the city, shared by link and kept off search engines.",
  },
  {
    icon: "dashboard",
    title: "A dashboard for the family",
    detail:
      "The countdown, today's priorities, payments due and RSVPs at a glance, plus an activity log of who did what.",
  },
  {
    icon: "gallery",
    title: "Photos from everyone",
    detail:
      "A private gallery guests add to by scanning a QR code at each event, and an area for the photographer.",
    soon: true,
  },
  {
    icon: "phone",
    title: "Livestream for family far away",
    detail:
      "A YouTube Live stream on the website and every invitation, for family who can't travel.",
    soon: true,
  },
];

export function FeatureGrid() {
  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="scroll-mt-16 border-y border-border bg-surface"
    >
      <div className={section}>
        <SectionTitle
          id="features-title"
          kicker="Features"
          title="Everything the wedding needs, nothing it doesn't"
        />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <li
              key={feature.title}
              className="flex gap-4 rounded-card border border-border bg-bg p-5 transition duration-200 hover:-translate-y-0.5 hover:border-marigold/60 hover:shadow-card"
            >
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-surface ring-2 ring-marigold/40 ring-offset-2 ring-offset-bg">
                <Icon name={feature.icon} />
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-text">{feature.title}</h3>
                  {feature.soon && (
                    <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-caption text-text-muted">
                      Coming soon
                    </span>
                  )}
                </span>
                <p className="mt-1 text-small leading-relaxed text-text-muted">
                  {feature.detail}
                </p>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const steps = [
  {
    title: "Set up your wedding",
    detail: "Sign up, then add the couple's names, the date and the city.",
  },
  {
    title: "Add the ceremonies",
    detail:
      "Haldi, Mehendi, Sangeet, Pelli, Reception: times, venues, dress codes.",
  },
  {
    title: "Bring in the family",
    detail:
      "Invite parents, siblings and cousins to plan as Admins or Managers.",
  },
  {
    title: "Invite your guests",
    detail:
      "Send personal links, collect RSVPs and hand the caterer a headcount.",
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className={`scroll-mt-16 ${section}`}
    >
      <SectionTitle
        id="how-title"
        kicker="How it works"
        title="Ready in four steps"
      />
      <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className={`p-6 transition duration-200 hover:-translate-y-0.5 hover:border-marigold/60 ${cardSurface}`}
          >
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-accent font-display font-semibold text-surface ring-2 ring-marigold/50 ring-offset-2 ring-offset-surface">
              {i + 1}
            </span>
            <h3 className="mt-4 font-display text-heading text-text">
              {step.title}
            </h3>
            <p className="mt-2 text-small leading-relaxed text-text-muted">
              {step.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const guestPoints = [
  "Their own invitation, addressed to their family",
  "Only the ceremonies they're invited to, with time, venue, map and dress code",
  "Attending or not, and how many, for each event",
  "Change of plans? They can update their answer until the RSVP date",
];

// An illustration of a household's invitation, not real data.
function InvitationPreview() {
  return (
    <div
      aria-hidden="true"
      className={`mx-auto w-full max-w-sm border-t-4 border-t-marigold/70 p-5 ${cardSurface}`}
    >
      <p className="text-center text-caption tracking-wider text-text-muted uppercase">
        Ananya &amp; Rohan
      </p>
      <p className="mt-2 text-center font-script text-title text-accent">
        Dear Sharma family,
      </p>
      <p className="mt-1 text-center text-small text-text-muted">
        We invite you to celebrate with us
      </p>
      <div className="mt-5 rounded-control border border-border bg-bg p-4">
        <p className="font-display text-heading text-text">Pelli</p>
        <p className="mt-2 flex items-center gap-2 text-small text-text-muted">
          <Icon name="clock" className="size-4" /> Fri, 28 Jan · 7:00 PM
        </p>
        <p className="mt-1 flex items-center gap-2 text-small text-text-muted">
          <Icon name="pin" className="size-4" /> Grand Ballroom, Hyderabad
        </p>
        <p className="mt-4 text-small font-medium text-text">
          Will your family attend?
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-small font-medium">
          <span className="rounded-control bg-accent py-2.5 text-center text-surface">
            Attending
          </span>
          <span className="rounded-control border border-border bg-surface py-2.5 text-center text-text-muted">
            Not attending
          </span>
        </div>
        <p className="mt-3 text-small text-text-muted">
          Coming: <strong className="text-text">3</strong> of 4
        </p>
      </div>
    </div>
  );
}

export function ForGuests() {
  return (
    <section
      id="for-guests"
      aria-labelledby="guests-title"
      className="scroll-mt-16 border-y border-border bg-surface"
    >
      <div className={`grid items-center gap-12 lg:grid-cols-2 ${section}`}>
        <div className="min-w-0">
          <Eyebrow>For guests</Eyebrow>
          <h2 id="guests-title" className={heading}>
            A personal invitation, one tap away
          </h2>
          <p className="mt-4 text-body leading-relaxed text-text-muted">
            Every household gets its own link. It opens in any phone&apos;s
            browser, with nothing to install and no password to remember.
          </p>
          <ul className="mt-6 flex flex-col gap-3">
            {guestPoints.map((point) => (
              <li key={point} className="flex gap-3 text-text">
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-caption text-surface"
                >
                  ✓
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <InvitationPreview />
      </div>
    </section>
  );
}

const questions = [
  {
    q: "Who can see our wedding?",
    a: "Only the family members you invite. Each guest household sees just its own invitation and the events it's invited to. The public website shows only what you choose, and asks search engines not to list it.",
  },
  {
    q: "Do guests need to install anything?",
    a: "No. Guests open their personal link from WhatsApp or email in their phone's browser. There's no app and no account.",
  },
  {
    q: "Can several of us plan together?",
    a: "Yes. Admins manage everything, including members and deletions; Managers handle the day-to-day work such as tasks, guests, vendors and expenses.",
  },
  {
    q: "Can we bring in our existing guest list?",
    a: "Yes. Upload an Excel or CSV file; WedHub checks every row, shows you what it will add or update, and only then imports it.",
  },
  {
    q: "What do we give the caterer?",
    a: "Each event has a headcount you can download as Excel or PDF: attending households by name with how many people, and a total. No phone numbers or emails are included.",
  },
  {
    q: "Does it work on a phone?",
    a: "Yes. WedHub is designed for phones first, for organisers and guests alike.",
  },
];

export function LandingFaq() {
  return (
    <section aria-labelledby="faq-title" className={section}>
      <SectionTitle
        id="faq-title"
        kicker="Questions"
        title="Before you start"
      />
      <div className="mx-auto mt-12 flex max-w-3xl flex-col gap-3">
        {questions.map((item) => (
          <details
            key={item.q}
            className={`group p-5 transition-colors duration-200 open:border-marigold/60 ${cardSurface}`}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-control font-semibold text-text group-open:text-accent focus-visible:outline-2 focus-visible:outline-accent">
              {item.q}
              <Icon
                name="chevronDown"
                className="size-5 shrink-0 text-text-muted transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="mt-2 leading-relaxed text-text-muted">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** The closing call to action, or a way back in for a signed-in visitor. */
export function ClosingCta({
  account,
}: {
  account: { href: string; label: string } | null;
}) {
  return (
    <section
      aria-labelledby="cta-title"
      className="px-4 pb-16 md:px-8 md:pb-24"
    >
      <div className="mx-auto max-w-4xl rounded-card border border-marigold/60 bg-linear-to-br from-accent to-accent-hover px-6 py-14 text-center shadow-card md:px-12">
        <span
          aria-hidden="true"
          className="mb-5 flex items-center justify-center gap-2"
        >
          <span className="h-px w-12 bg-marigold/80" />
          <span className="size-1.5 rotate-45 bg-marigold" />
          <span className="h-px w-12 bg-marigold/80" />
        </span>
        <h2
          id="cta-title"
          className="font-display text-title text-surface md:text-display"
        >
          Start planning together today
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-accent-tint">
          Set up your wedding in a minute, then invite the family to join you.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          {account ? (
            <Link
              href={account.href}
              className="inline-flex min-h-11 items-center justify-center rounded-control bg-surface px-6 font-medium text-accent hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface"
            >
              {account.label}
            </Link>
          ) : (
            <>
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center justify-center rounded-control bg-surface px-6 font-medium text-accent hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface"
              >
                Create your wedding
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center justify-center rounded-control border border-surface px-6 font-medium text-surface hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface"
              >
                Log in
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-marigold/40 bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 md:flex-row md:items-center md:justify-between md:px-8">
        <div>
          <Wordmark />
          <p className="mt-2 text-small text-text-muted">
            From chaos to a perfect celebration.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-small">
            <li>
              <a href="#features" className={linkClass}>
                Features
              </a>
            </li>
            <li>
              <a href="#how-it-works" className={linkClass}>
                How it works
              </a>
            </li>
            <li>
              <a href="#for-guests" className={linkClass}>
                For guests
              </a>
            </li>
            <li>
              <Link href="/login" className={linkClass}>
                Log in
              </Link>
            </li>
            <li>
              <Link href="/signup" className={linkClass}>
                Sign up
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <p className="border-t border-marigold/30 px-4 py-4 text-center text-caption text-text-muted">
        © {new Date().getFullYear()} WedHub · Made for Indian weddings
      </p>
    </footer>
  );
}
