import Image from "next/image";
import Link from "next/link";

import { cardSurface } from "@/components/ui/Card";
import { formatDate } from "@/lib/format";
import couple from "../../../public/brand/couple-line.png";
import type { Dashboard } from "@/modules/dashboard";

/** "451 days to go", "1 day to go", "The wedding is today", "Married 3 days ago". */
export function countdownLabel(daysLeft: number): string {
  if (daysLeft > 1) return `${daysLeft.toLocaleString("en-IN")} days to go`;
  if (daysLeft === 1) return "1 day to go";
  if (daysLeft === 0) return "The wedding is today";
  const ago = -daysLeft;
  return `Married ${ago.toLocaleString("en-IN")} ${ago === 1 ? "day" : "days"} ago`;
}

interface CountdownCardProps {
  countdown: Dashboard["countdown"];
  tasks: Dashboard["tasks"];
}

/**
 * The dashboard's top card, laid out as the Stitch dashboard (decision 79):
 * the PRD's Countdown, then the task counts by status as a row of chips
 * (the progress bar was removed at the owner's request, decision 106). With
 * no tasks yet, the counts give way to one line offering to add the first
 * (decision 104).
 */
export function CountdownCard({ countdown, tasks }: CountdownCardProps) {
  const total = tasks.todo + tasks.inProgress + tasks.completed;
  const counts = [
    { label: "To do", value: tasks.todo, danger: false },
    { label: "In progress", value: tasks.inProgress, danger: false },
    { label: "Completed", value: tasks.completed, danger: false },
    { label: "Overdue", value: tasks.overdue, danger: tasks.overdue > 0 },
  ];

  return (
    <section
      aria-labelledby="card-countdown"
      className={`border-l-4 border-l-marigold bg-linear-to-br from-surface to-accent-tint p-6 md:p-8 ${cardSurface}`}
    >
      <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h2
            id="card-countdown"
            className="text-caption font-semibold tracking-wider text-accent uppercase"
          >
            Wedding countdown
          </h2>
          {/* The days left, large, so they're the first thing seen
              (decision 107). */}
          {countdown.daysLeft > 1 ? (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-3 text-accent">
              <span className="font-display text-display font-semibold tracking-tight md:text-script">
                {countdown.daysLeft.toLocaleString("en-IN")}
              </span>
              <span className="font-display text-heading">days to go</span>
            </p>
          ) : (
            <p className="mt-3 font-display text-title font-semibold text-accent md:text-display">
              {countdownLabel(countdown.daysLeft)}
            </p>
          )}
          <p className="mt-3 font-script text-title wrap-anywhere text-text">
            {countdown.title}
          </p>
          <p className="mt-1 text-small font-medium wrap-anywhere text-text-muted">
            {formatDate(countdown.date, "long")} · {countdown.city}
          </p>
        </div>
        {/* The owner's line drawing of the couple (decision 108). */}
        <Image
          src={couple}
          alt=""
          unoptimized
          className="hidden h-auto w-56 shrink-0 self-center sm:block md:mr-8 lg:w-64"
        />
      </div>

      {total === 0 ? (
        <p className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border pt-4 text-small text-text-muted">
          No tasks yet. Add who does what, by when.
          <Link
            href="/tasks/new"
            className="inline-flex min-h-11 items-center gap-2 rounded-control font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
          >
            Add a task <span aria-hidden="true">→</span>
          </Link>
        </p>
      ) : (
        <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-3 border-t border-border pt-6">
          {counts.map(({ label, value, danger }) => (
            <div key={label} className="flex items-center gap-2">
              <dt
                className={`text-small font-medium ${danger ? "text-danger" : "text-text"}`}
              >
                {label}
              </dt>
              <dd
                className={`inline-flex min-w-7 justify-center rounded-full border px-2 text-caption font-medium ${
                  danger
                    ? "border-danger/30 text-danger"
                    : "border-border text-text-muted"
                }`}
              >
                {value.toLocaleString("en-IN")}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
