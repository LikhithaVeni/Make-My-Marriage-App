"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useWeddingBrand } from "@/components/layout/wedding-brand";
import { Icon, type IconName } from "@/components/ui/Icon";

interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  /** False until the page exists; shown as "Soon" instead of a dead link. */
  available: boolean;
}

// Every organiser area from the Screens table in docs/PRD_v1.md (mapping in
// docs/decisions.md), in groups with a small heading each (decision 102).
// Used by both the desktop sidebar and the mobile menu.
const groups: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Plan",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: "dashboard",
        available: true,
      },
      { label: "Events", href: "/events", icon: "calendar", available: true },
      { label: "Tasks", href: "/tasks", icon: "tasks", available: true },
    ],
  },
  {
    heading: "People",
    items: [
      { label: "Guests", href: "/guests", icon: "guests", available: true },
      {
        label: "Invitations",
        href: "/invitations",
        icon: "mail",
        available: true,
      },
    ],
  },
  {
    heading: "Money & vendors",
    items: [
      { label: "Expenses", href: "/expenses", icon: "wallet", available: true },
      { label: "Vendors", href: "/vendors", icon: "store", available: true },
      {
        label: "Wedding-day contacts",
        href: "/vendors/contacts",
        icon: "phone",
        available: true,
      },
    ],
  },
  {
    heading: "Share",
    items: [
      { label: "Gallery", href: "/gallery", icon: "gallery", available: true },
      {
        label: "Website & livestream",
        href: "/website",
        icon: "globe",
        available: true,
      },
      {
        label: "Activity",
        href: "/activity",
        icon: "history",
        available: true,
      },
    ],
  },
];

const mainItems = groups.flatMap((group) => group.items);

// Admin only (PRD screens: Settings is for Admins), so it isn't shown to
// Managers at all.
const settingsItem: NavItem = {
  label: "Settings",
  href: "/settings",
  icon: "settings",
  available: true,
};

/** The most specific item whose href matches the current path. */
function activeHref(pathname: string): string | undefined {
  return [...mainItems, settingsItem]
    .map((item) => item.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}

const itemClass =
  "flex min-h-11 items-center justify-between gap-3 rounded-control px-3 text-small transition-colors duration-150 md:min-h-10";

function NavEntry({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: () => void;
}) {
  if (!item.available) {
    return (
      <span aria-disabled="true" className={`${itemClass} text-bg/50`}>
        <span className="flex min-w-0 items-center gap-3">
          <Icon name={item.icon} />
          <span className="truncate">{item.label}</span>
        </span>
        <span className="text-caption">Soon</span>
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={`${itemClass} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-bg ${
        active
          ? "bg-bg font-semibold text-accent shadow-[inset_3px_0_0_var(--color-marigold)]"
          : "font-medium text-bg/85 hover:bg-bg/10 hover:text-bg"
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <Icon
          name={item.icon}
          className={`size-5 ${active ? "text-accent" : "text-bg/90"}`}
        />
        <span className="truncate">{item.label}</span>
      </span>
    </Link>
  );
}

export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const current = activeHref(usePathname());
  const { role } = useWeddingBrand();

  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-2 px-3 pb-3">
      {groups.map((group) => (
        <div key={group.heading}>
          <p className="px-3 pb-1 text-caption font-semibold tracking-widest text-bg/60 uppercase">
            {group.heading}
          </p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => (
              <li key={item.href}>
                <NavEntry
                  item={item}
                  active={item.href === current}
                  onNavigate={onNavigate}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {role === "ADMIN" && (
        <ul className="mt-auto border-t border-marigold/30 pt-2">
          <li>
            <NavEntry
              item={settingsItem}
              active={settingsItem.href === current}
              onNavigate={onNavigate}
            />
          </li>
        </ul>
      )}
    </nav>
  );
}
