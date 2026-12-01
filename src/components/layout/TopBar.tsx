import { MobileNav } from "@/components/layout/MobileNav";
import { NotificationBell } from "@/components/layout/NotificationBell";

/** Page header with the page title, the mobile menu button and the notifications bell. */
export function TopBar({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-surface px-4 md:px-8">
      <MobileNav />
      <h1 className="truncate font-display text-heading">{title}</h1>
      <NotificationBell />
    </header>
  );
}
