"use client";

import { Monogram } from "@/components/brand/Monogram";
import { AccountFooter } from "@/components/layout/AccountFooter";
import { NavLinks } from "@/components/layout/NavLinks";
import { useSidebarState } from "@/components/layout/sidebar-state";
import { SidebarToggle } from "@/components/layout/SidebarToggle";
import type { WeddingBrand } from "@/components/layout/wedding-brand";

/**
 * Desktop navigation, shown from 768px up: a maroon panel with ivory text,
 * set apart from the light top bar and cards (decisions 100 and 102).
 * Smaller screens use MobileNav, styled the same.
 *
 * The menu button sits in its top-left corner (decision 109). Hiding the
 * menu slides only the panel away, uncovering the backdrop behind it; the
 * page moves a little left and gets the same margin on the right (see
 * SidebarContent), so the ornaments show on both sides. Hidden, the menu
 * can't be tabbed into, and the button stays in the corner to bring it back.
 */
export function Sidebar({ brand }: { brand: WeddingBrand }) {
  const { open } = useSidebarState();
  return (
    <div
      className={`hidden shrink-0 transition-[width] duration-300 motion-reduce:transition-none md:block ${
        open ? "w-60" : "w-32"
      }`}
    >
      <SidebarToggle />
      <aside
        id="app-sidebar"
        aria-label="Menu"
        inert={!open}
        className={`fixed inset-y-0 left-0 z-20 w-60 border-r border-marigold/50 bg-linear-to-b from-accent/70 to-accent-hover/80 transition duration-300 motion-reduce:transition-none ${
          open ? "translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <div className="flex h-full flex-col overflow-y-auto">
          {/* Room on the left for the menu button. */}
          <div className="flex h-16 shrink-0 items-center gap-3 border-b border-marigold/30 pr-4 pl-14">
            <Monogram initials={brand.monogram} onDark />
            <span className="truncate font-display text-body font-semibold tracking-wide text-bg">
              {brand.title}
            </span>
          </div>
          <div className="flex flex-1 flex-col pt-2">
            <NavLinks />
          </div>
          <AccountFooter userName={brand.userName} role={brand.role} />
        </div>
      </aside>
    </div>
  );
}
