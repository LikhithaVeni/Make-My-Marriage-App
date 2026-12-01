import { cardSurface } from "@/components/ui/Card";
import { ProgressBar, progressPercent } from "@/components/ui/ProgressBar";
import { formatDate } from "@/lib/format";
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
 * the PRD's Countdown on the left, Task progress on the right, and the task
 * counts by status as a row of chips. The cover image waits for photo
 * storage.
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
    <section aria-labelledby="card-countdown" className={`p-6 ${cardSurface}`}>
      <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h2
            id="card-countdown"
            className="text-caption font-medium tracking-wider text-text-muted uppercase"
          >
            Wedding countdown
          </h2>
          <p className="mt-2 font-display text-title text-text">
            {countdownLabel(countdown.daysLeft)}
          </p>
          <p className="mt-1 text-small wrap-anywhere text-text-muted">
            {/* The top bar's subtitle names the wedding from 640px up. */}
            <span className="sm:hidden">{countdown.title} · </span>
            {formatDate(countdown.date, "long")} · {countdown.city}
          </p>
        </div>

        <div className="md:w-96 md:pt-2">
          {total === 0 ? (
            <p className="text-small text-text-muted">No tasks yet</p>
          ) : (
            <>
              <p className="flex items-baseline justify-between gap-4 text-small">
                <span className="text-text">
                  {tasks.completed.toLocaleString("en-IN")} of{" "}
                  {total.toLocaleString("en-IN")} tasks completed
                </span>
                <span className="font-medium text-accent">
                  {progressPercent(tasks.completed, total)}%
                </span>
              </p>
              <div className="mt-2">
                <ProgressBar
                  value={tasks.completed}
                  max={total}
                  label="Tasks completed"
                />
              </div>
            </>
          )}
        </div>
      </div>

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
    </section>
  );
}
