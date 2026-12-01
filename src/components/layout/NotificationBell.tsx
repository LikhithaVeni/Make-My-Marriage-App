"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { formatTimeAgo } from "@/lib/format";
import type { NotificationView } from "@/modules/notifications";

/** System Design: the bell polls every 60 seconds while the app is open. */
const POLL_MS = 60_000;

interface Feed {
  notifications: NotificationView[];
  unreadCount: number;
}

async function fetchFeed(): Promise<Feed | null> {
  try {
    const response = await fetch("/api/v1/notifications?limit=20", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      data: NotificationView[];
      unreadCount: number;
    };
    return { notifications: body.data, unreadCount: body.unreadCount };
  } catch {
    // Offline or between deploys: try again at the next poll.
    return null;
  }
}

async function markRead(body: { ids: string[] } | { all: true }) {
  try {
    await fetch("/api/v1/notifications/read", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "mmm",
      },
      body: JSON.stringify(body),
    });
  } catch {
    // The next poll shows the true state.
  }
}

/**
 * The top bar's bell (PRD "Notifications": "A bell icon shows unread in-app
 * notifications"): an unread count, and a list that opens on tap.
 */
export function NotificationBell() {
  const router = useRouter();
  const panelId = useId();
  const [feed, setFeed] = useState<Feed>({ notifications: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const next = await fetchFeed();
    if (next) setFeed(next);
  }, []);

  // Poll while the tab is visible, and check again when it comes back.
  useEffect(() => {
    // The first check runs on the next tick, like every later one.
    const first = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Close on Escape or a tap outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  async function openNotice(notice: NotificationView) {
    if (!notice.readAt) {
      setFeed((current) => ({
        unreadCount: Math.max(0, current.unreadCount - 1),
        notifications: current.notifications.map((item) =>
          item.id === notice.id
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      }));
      await markRead({ ids: [notice.id] });
    }
    setOpen(false);
    if (notice.link) router.push(notice.link);
  }

  async function markAllRead() {
    setFeed((current) => ({
      unreadCount: 0,
      notifications: current.notifications.map((item) => ({
        ...item,
        readAt: item.readAt ?? new Date().toISOString(),
      })),
    }));
    await markRead({ all: true });
  }

  const unread = feed.unreadCount;
  const label =
    unread === 0 ? "Notifications" : `Notifications, ${unread} unread`;

  return (
    <div ref={wrapper} className="relative -mr-2 ml-auto shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void refresh();
        }}
        className="relative inline-flex size-11 items-center justify-center rounded-control text-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-6"
        >
          <path d="M6 9a6 6 0 1 1 12 0c0 4.5 1.5 6 2 7H4c.5-1 2-2.5 2-7Z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-caption font-medium text-surface"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-4 top-16 z-20 max-h-[70dvh] overflow-y-auto rounded-card border border-border bg-surface sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
            <p className="font-display text-heading text-text">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="min-h-11 rounded-control px-2 text-small font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
              >
                Mark all as read
              </button>
            )}
          </div>
          {feed.notifications.length === 0 ? (
            <p className="px-4 py-6 text-center text-small text-text-muted">
              Nothing yet. You&apos;ll see tasks assigned to you and other news
              here.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {feed.notifications.map((notice) => (
                <li key={notice.id}>
                  <button
                    type="button"
                    onClick={() => openNotice(notice)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-accent-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-2 size-2 shrink-0 rounded-full ${notice.readAt ? "bg-transparent" : "bg-accent"}`}
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      <span
                        className={`block text-text ${notice.readAt ? "" : "font-medium"}`}
                      >
                        {!notice.readAt && (
                          <span className="sr-only">Unread: </span>
                        )}
                        {notice.title}
                      </span>
                      {notice.body && (
                        <span className="block text-small text-text-muted">
                          {notice.body}
                        </span>
                      )}
                      <span className="block text-caption text-text-muted">
                        {formatTimeAgo(notice.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
