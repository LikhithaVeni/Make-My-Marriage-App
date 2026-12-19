import Link from "next/link";

import { Wordmark } from "@/components/brand/Wordmark";
import { ButtonLink } from "@/components/ui/ButtonLink";

import { AccountActions } from "./AccountActions";
import { landingAccount } from "./landing-account";

const sections = [
  { label: "Features", href: "/#features" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "For guests", href: "/#for-guests" },
];

const linkClass =
  "rounded-control px-3 py-2 text-small font-medium text-text transition-colors duration-150 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent";

/**
 * Landing page header: product name, section links (from 768px), then Log in
 * and Sign up, or, for a signed-in visitor, their name and a button back in.
 */
export async function LandingHeader() {
  const account = await landingAccount();
  return (
    <header className="sticky top-0 z-10 border-b border-marigold/40 bg-surface/90 shadow-sm backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 md:px-8">
        <Link
          href="/"
          className="rounded-control focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Wordmark />
        </Link>

        <nav aria-label="Sections" className="mx-auto hidden md:block">
          <ul className="flex gap-2">
            {sections.map((section) => (
              <li key={section.href}>
                <a href={section.href} className={linkClass}>
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {account ? (
          <AccountActions account={account} />
        ) : (
          <div className="ml-auto flex items-center gap-1 md:ml-0">
            <Link
              href="/login"
              className={`${linkClass} min-h-11 content-center`}
            >
              Log in
            </Link>
            {/* On phones the hero's own Sign up button is just below. */}
            <div className="hidden sm:block">
              <ButtonLink href="/signup">Sign up</ButtonLink>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
