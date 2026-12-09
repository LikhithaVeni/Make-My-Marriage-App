import Image from "next/image";

// The right half of log in and sign up (from 1024px): the WedHub logo, alone
// on log in and with the three steps to start on sign up. Phones show only
// the logo, above the form (BrandLogo). Decision 89.

const LOGO = {
  src: "/brand/wedhub-logo.png",
  width: 1100,
  height: 620,
  alt: "WedHub: from chaos to a perfect celebration",
};

const steps = [
  { title: "Create your account", detail: "Your name, email and a password." },
  {
    title: "Set up your wedding",
    detail: "The couple's names, the date and the city.",
  },
  {
    title: "Invite the family",
    detail: "Each person gets their own login as Admin or Manager.",
  },
];

/** The logo alone: above the form on phones and tablets. */
export function BrandLogo() {
  return (
    <Image
      {...LOGO}
      alt={LOGO.alt}
      priority
      sizes="(min-width: 640px) 360px, 80vw"
      className="mx-auto mb-6 h-auto w-4/5 max-w-90 rounded-card lg:hidden"
    />
  );
}

export function AuthShowcase({ variant }: { variant: "login" | "signup" }) {
  const logo = (
    <Image
      {...LOGO}
      alt={LOGO.alt}
      priority
      sizes="(min-width: 1152px) 552px, 45vw"
      className={`h-auto w-full ${variant === "login" ? "" : "border-b border-border"}`}
    />
  );
  // Log in shows the logo alone (the owner's choice, decision 89).
  if (variant === "login") {
    return (
      <aside
        aria-label="About WedHub"
        className="hidden min-w-0 overflow-hidden rounded-card border border-border lg:block"
      >
        {logo}
      </aside>
    );
  }
  return (
    <aside
      aria-label="About WedHub"
      className="hidden min-w-0 overflow-hidden rounded-card border border-border bg-surface lg:block"
    >
      {logo}
      <div className="p-8">
        <p className="text-caption font-medium tracking-wider text-accent uppercase">
          Plan together, celebrate together
        </p>
        <p className="mt-2 font-display text-title text-text">
          Ready in three steps.
        </p>
        <ol className="mt-6 flex flex-col gap-4">
          {steps.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-small font-medium text-surface">
                {i + 1}
              </span>
              <span>
                <span className="block font-medium text-text">
                  {step.title}
                </span>
                <span className="block text-small text-text-muted">
                  {step.detail}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-8 flex items-center gap-2 border-t border-border pt-5 text-small text-text-muted">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4 shrink-0 text-accent"
          >
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          Private to your family. Guests see only their own invitation.
        </p>
      </div>
    </aside>
  );
}
