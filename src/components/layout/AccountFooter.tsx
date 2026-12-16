import Link from "next/link";

import { LogoutButton } from "@/components/auth/LogoutButton";
import type { WeddingBrand } from "@/components/layout/wedding-brand";

const ROLE_LABELS: Record<WeddingBrand["role"], string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  PHOTOGRAPHER: "Photographer",
};

/**
 * Bottom of the sidebar and mobile menu: who is signed in, with their role
 * (a link to their account: name and password), and Log out. Laid out as
 * the Stitch dashboard's user card (decision 79).
 */
export function AccountFooter({
  userName,
  role,
  onNavigate,
}: {
  userName: string;
  role: WeddingBrand["role"];
  onNavigate?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-3">
      <Link
        href="/account"
        onClick={onNavigate}
        title="Your account"
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-control px-3 py-1 hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent font-display text-small font-medium text-surface"
        >
          {userName.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-small font-medium text-text">
            {userName}
          </span>
          <span className="block text-caption font-medium text-text">
            {ROLE_LABELS[role]}
          </span>
        </span>
      </Link>
      <LogoutButton className="min-h-11 shrink-0 px-2 text-small" />
    </div>
  );
}
