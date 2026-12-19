import { MobileNav } from "@/components/layout/MobileNav";
import { NewMenu, TopBarAvatar } from "@/components/layout/NewMenu";
import { NotificationBell } from "@/components/layout/NotificationBell";

interface TopBarProps {
  title: string;
  /** A short line under the title, e.g. "KaLi's era · 28 Jan 2028". */
  subtitle?: string;
}

/**
 * Page header: the menu button on phones (MobileNav; on desktop it's in the
 * sidebar's corner, decision 109), the page title, then the bell, the
 * "+ New" menu and the account avatar (Stitch dashboard; decision 79).
 */
export function TopBar({ title, subtitle }: TopBarProps) {
  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b border-marigold/40 bg-surface/90 px-4 shadow-sm backdrop-blur-sm md:px-8">
      <MobileNav />
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-heading font-semibold tracking-tight text-accent">
          {title}
        </h1>
        {subtitle && (
          <p className="hidden truncate text-caption font-medium text-text-muted sm:block">
            {subtitle}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1 md:gap-2">
        <NotificationBell />
        <NewMenu />
        <TopBarAvatar />
      </div>
    </header>
  );
}
