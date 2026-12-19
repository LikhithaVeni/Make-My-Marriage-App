"use client";

import Link from "next/link";
import { useState } from "react";

import { PRIORITY_LABELS } from "@/components/tasks/task-labels";
import { Badge } from "@/components/ui/Badge";
import { Card, CardLink } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { daysBetween, formatDayMonth, formatDue } from "@/lib/format";
import type { Dashboard } from "@/modules/dashboard";

interface MyTasksCardProps {
  tasks: Dashboard["myTasks"];
  counts: Dashboard["myTaskCounts"];
  /**
   * Today in Asia/Kolkata, for "Due in 3 days" labels and the This week tab.
   * Whether a task is overdue comes from the server's `overdue` flag.
   */
  today: string;
  className?: string;
}

type Tab = "all" | "overdue" | "week";

/** Not overdue and due within the next 7 days, today included. */
function dueThisWeek(task: Dashboard["myTasks"][number], today: string) {
  return (
    !task.overdue &&
    task.dueDate !== null &&
    daysBetween(today, task.dueDate) < 7
  );
}

/** "YYYY-MM-DD" a week after `today`, for the Tasks page's "due before". */
function weekAfter(today: string): string {
  const at = new Date(`${today}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + 7);
  return at.toISOString().slice(0, 10);
}

/**
 * Tasks assigned to the viewer, overdue first (PRD, "My tasks"), with the
 * Stitch dashboard's All / Overdue / This week tabs (decision 79). The card
 * holds up to 10 tasks; a tab with more links to the full list.
 */
export function MyTasksCard({
  tasks,
  counts,
  today,
  className,
}: MyTasksCardProps) {
  const [tab, setTab] = useState<Tab>("all");

  const tabs: { id: Tab; label: string; count: number; href: string }[] = [
    {
      id: "all",
      label: "All",
      count: counts.open,
      href: "/tasks?assigneeId=me&status=TODO&status=IN_PROGRESS",
    },
    {
      id: "overdue",
      label: "Overdue",
      count: counts.overdue,
      href: "/tasks?assigneeId=me&overdue=true",
    },
    {
      id: "week",
      label: "This week",
      count: counts.dueThisWeek,
      href: `/tasks?assigneeId=me&status=TODO&status=IN_PROGRESS&dueBefore=${weekAfter(today)}`,
    },
  ];
  const current = tabs.find((item) => item.id === tab)!;
  const shown = tasks.filter((task) =>
    tab === "overdue"
      ? task.overdue
      : tab === "week"
        ? dueThisWeek(task, today)
        : true,
  );

  return (
    <Card
      title="My tasks"
      description="Assigned to you, overdue first"
      className={className}
      footer={
        <CardLink
          label={
            shown.length < current.count
              ? `View all ${current.count.toLocaleString("en-IN")}`
              : "View my tasks"
          }
          href={current.href}
          available
        />
      }
    >
      {counts.open > 0 && (
        <div
          role="group"
          aria-label="Show tasks"
          className="mb-3 flex w-fit max-w-full flex-wrap gap-1 rounded-control border border-border bg-bg p-1"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-11 rounded-control px-3 text-small focus-visible:outline-2 focus-visible:outline-accent ${
                tab === item.id
                  ? "border border-border bg-surface font-medium text-accent"
                  : item.id === "overdue" && item.count > 0
                    ? "text-danger hover:bg-surface"
                    : "text-text-muted hover:bg-surface hover:text-text"
              }`}
            >
              {item.label} ({item.count.toLocaleString("en-IN")})
            </button>
          ))}
        </div>
      )}

      {counts.open === 0 ? (
        <div className="flex h-full items-center justify-center">
          <EmptyState
            title="No tasks assigned to you"
            description="Tasks assigned to you will show here, overdue first."
          >
            <Link
              href="/tasks/new"
              className="inline-flex min-h-11 items-center rounded-control border border-accent px-4 text-small font-medium text-accent transition-colors duration-150 hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent"
            >
              Add a task
            </Link>
          </EmptyState>
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          title={
            tab === "overdue"
              ? "Nothing overdue"
              : current.count > 0
                ? "More tasks on the Tasks page"
                : "Nothing due this week"
          }
          description={
            current.count > 0
              ? "Open the full list to see them."
              : "Tasks due in the next 7 days show here."
          }
        />
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((task) => {
            const priority = PRIORITY_LABELS[task.priority];
            return (
              <li key={task.id} className="py-1">
                <Link
                  href={`/tasks/${task.id}`}
                  className="-mx-3 flex items-start justify-between gap-4 rounded-control px-3 py-2 hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <div className="min-w-0 wrap-anywhere">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-text">
                      <span className="min-w-0">{task.title}</span>
                      {task.overdue && <Badge tone="danger">Overdue</Badge>}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-small">
                      {task.dueDate && (
                        <span
                          className={
                            task.overdue ? "text-danger" : "text-text-muted"
                          }
                        >
                          {task.overdue
                            ? `Due ${formatDayMonth(task.dueDate)}`
                            : formatDue(task.dueDate, today)}
                        </span>
                      )}
                      {task.eventName && <Badge>{task.eventName}</Badge>}
                    </div>
                  </div>
                  <Badge tone={priority.tone}>{priority.label}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
