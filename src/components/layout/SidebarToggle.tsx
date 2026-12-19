"use client";

import { useSidebarState } from "@/components/layout/sidebar-state";

/**
 * The desktop menu button, fixed in the top-left corner (decision 109): on
 * the maroon menu it's ivory; with the menu hidden it's a small maroon button
 * on the page, to bring the menu back. Phones use MobileNav.
 */
export function SidebarToggle() {
  const { open, toggle } = useSidebarState();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={open ? "Hide menu" : "Show menu"}
      aria-expanded={open}
      aria-controls="app-sidebar"
      title={open ? "Hide menu" : "Show menu"}
      className={`fixed top-2.5 left-2 z-30 hidden size-11 items-center justify-center rounded-control transition-colors duration-200 focus-visible:outline-2 md:inline-flex ${
        open
          ? "text-bg hover:bg-bg/10 focus-visible:outline-bg"
          : "border border-marigold/60 bg-accent text-surface shadow-md hover:bg-accent-hover focus-visible:outline-accent"
      }`}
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
        <path d="M4 7h16M4 12h10M4 17h16" />
        <path d={open ? "M20 10l-2 2 2 2" : "M18 10l2 2-2 2"} />
      </svg>
    </button>
  );
}
