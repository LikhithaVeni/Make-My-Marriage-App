"use client";

import { useSidebarState } from "@/components/layout/sidebar-state";

/**
 * The page beside the desktop menu. With the menu hidden it gets a margin on
 * the right to match the one on the left, so the backdrop's ornaments show
 * on both sides (decision 109).
 */
export function SidebarContent({ children }: { children: React.ReactNode }) {
  const { open } = useSidebarState();
  return (
    <div
      className={`flex min-w-0 flex-1 flex-col transition-[margin] duration-300 motion-reduce:transition-none ${
        open ? "" : "md:mr-32"
      }`}
    >
      {children}
    </div>
  );
}
