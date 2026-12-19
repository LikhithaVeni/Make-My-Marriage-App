import Link from "next/link";

import { cardSurface } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { ProgressBar } from "@/components/ui/ProgressBar";

import { Eyebrow } from "./LandingSections";
import type { LandingAccount } from "./landing-account";

// An illustration of an example wedding's dashboard, not live data: the
// landing page is public, so it must never show a real wedding (docs/decisions.md,
// decisions 47 and 48). The figures match the dashboard's sample.
const preview = {
  wedding: "KaLi's era",
  date: "28 Jan 2028",
  daysLeft: 451,
  tasksDone: 31,
  tasksTotal: 82,
  stats: [
    { value: "5", label: "Ceremonies" },
    { value: "14", label: "Vendors" },
    { value: "₹18.5 L", label: "Spent" },
  ],
  priorities: [
    { title: "Book mehendi artist for cousins", owner: "Venu" },
    { title: "Shortlist caterers for the Pelli lunch", owner: "Karthik" },
  ],
  next: "Haldi · 26 Jan 2028, 9:00 AM",
};

function DashboardPreview() {
  return (
    <div
      aria-hidden="true"
      className={`min-w-0 p-4 shadow-xl ring-1 ring-marigold/30 ${cardSurface}`}
    >
      <div className="flex items-center gap-1.5 border-b border-border pb-3">
        <span className="size-2 rounded-full bg-border" />
        <span className="size-2 rounded-full bg-border" />
        <span className="size-2 rounded-full bg-border" />
        <span className="ml-auto text-caption text-text-muted">
          Example wedding
        </span>
      </div>
      <div className="mt-4 flex flex-col gap-3 rounded-control bg-bg p-3">
        <div className={`p-4 ${cardSurface}`}>
          <p className="text-caption font-medium tracking-wider text-text-muted uppercase">
            {preview.wedding} · {preview.date}
          </p>
          <p className="mt-1 font-display text-heading text-text">
            {preview.daysLeft} days to go
          </p>
          <p className="mt-1 text-caption text-text-muted">
            {preview.tasksDone} of {preview.tasksTotal} tasks done
          </p>
          <div className="mt-2">
            <ProgressBar
              value={preview.tasksDone}
              max={preview.tasksTotal}
              label="Tasks done"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {preview.stats.map((stat) => (
            <div
              key={stat.label}
              className={`px-1 py-3 text-center ${cardSurface}`}
            >
              <p className="font-display text-body whitespace-nowrap text-accent sm:text-heading">
                {stat.value}
              </p>
              <p className="text-caption text-text-muted">{stat.label}</p>
            </div>
          ))}
        </div>
        <div className={`p-4 ${cardSurface}`}>
          <p className="text-small font-medium text-text">
            Today&apos;s priorities
          </p>
          <ul className="mt-2 divide-y divide-border">
            {preview.priorities.map((task) => (
              <li
                key={task.title}
                className="flex items-center gap-2 py-2 text-small"
              >
                <span className="size-3.5 shrink-0 rounded-full border-2 border-accent" />
                <span className="min-w-0 flex-1 truncate text-text">
                  {task.title}
                </span>
                <span className="shrink-0 text-text-muted">{task.owner}</span>
              </li>
            ))}
          </ul>
        </div>
        <div
          className={`flex flex-wrap justify-between gap-2 p-3 text-small ${cardSurface}`}
        >
          <span className="text-text-muted">Next ceremony</span>
          <span className="font-medium text-text">{preview.next}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Headline, the two calls to action and a picture of the dashboard. A
 * signed-in visitor gets a button back into their wedding instead.
 */
export function Hero({ account }: { account: LandingAccount | null }) {
  return (
    // A soft maroon glow behind the hero, fading into the page (decision 105).
    <section
      aria-labelledby="hero-title"
      className="bg-linear-to-b from-accent-tint to-bg"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 md:px-8 md:py-24 lg:grid-cols-2">
        <div className="min-w-0">
          <Eyebrow>Private wedding workspace</Eyebrow>
          <h1
            id="hero-title"
            className="mt-5 font-display text-title font-semibold tracking-tight text-accent md:text-display"
          >
            From Haldi to Reception,{" "}
            <span className="block font-script text-display font-normal tracking-normal text-text md:mt-1 md:text-script">
              nothing slips through.
            </span>
          </h1>
          <p className="mt-6 max-w-lg text-body leading-relaxed text-text-muted">
            WedHub is one private place where the couple and their families plan
            the wedding together: every event, task, guest, rupee and memory, so
            the wedding day feels easy.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {account ? (
              <ButtonLink href={account.href}>{account.label}</ButtonLink>
            ) : (
              <ButtonLink href="/signup">Create your wedding</ButtonLink>
            )}
            <ButtonLink href="#how-it-works" variant="secondary">
              See how it works
            </ButtonLink>
          </div>
          {!account && (
            <p className="mt-4 text-small text-text-muted">
              Already planning?{" "}
              <Link
                href="/login"
                className="rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
              >
                Log in
              </Link>
            </p>
          )}
        </div>
        <DashboardPreview />
      </div>
    </section>
  );
}
