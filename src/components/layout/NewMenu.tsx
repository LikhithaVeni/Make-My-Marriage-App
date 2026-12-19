"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { useWeddingBrand } from "@/components/layout/wedding-brand";
import { Icon } from "@/components/ui/Icon";

interface NewItem {
  label: string;
  href: string;
  /** Roles allowed to add one (each module's policy). */
  roles: readonly string[];
}

const items: NewItem[] = [
  { label: "Event", href: "/events/new", roles: ["ADMIN"] },
  { label: "Task", href: "/tasks/new", roles: ["ADMIN", "MANAGER"] },
  { label: "Expense", href: "/expenses/new", roles: ["ADMIN", "MANAGER"] },
  { label: "Vendor", href: "/vendors/new", roles: ["ADMIN", "MANAGER"] },
];

/**
 * The top bar's "+ New" button from the Stitch dashboard (decision 79): a
 * short menu of what the signed-in person may add. Shows nothing for a role
 * that can add none of them.
 */
export function NewMenu() {
  const { role } = useWeddingBrand();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const allowed = items.filter((item) => item.roles.includes(role));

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

  if (allowed.length === 0) return null;

  return (
    <div ref={wrapper} className="relative shrink-0">
      <button
        type="button"
        aria-label="New"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex min-h-11 items-center gap-1 rounded-control border border-marigold/60 bg-accent px-3 text-small font-medium text-surface shadow-sm transition duration-150 hover:bg-accent-hover hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Icon name="plus" />
        <span className="hidden sm:inline">New</span>
        <Icon name="chevronDown" className="hidden size-4 sm:block" />
      </button>
      {open && (
        <ul
          id={menuId}
          className="absolute top-12 right-0 z-20 w-44 rounded-card border border-border bg-surface py-2"
        >
          {allowed.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center px-4 text-small text-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The signed-in person's initial, linking to their account (desktop only). */
export function TopBarAvatar() {
  const { userName } = useWeddingBrand();
  return (
    <Link
      href="/account"
      aria-label="Your account"
      title="Your account"
      className="hidden size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent md:inline-flex"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-9 items-center justify-center rounded-full bg-accent font-display text-small font-medium text-surface"
      >
        {userName.charAt(0).toUpperCase()}
      </span>
    </Link>
  );
}
