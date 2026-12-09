import { LandingHeader } from "@/components/landing/LandingHeader";

/**
 * Sign up and log in look like the landing page: the same header, then two
 * columns from 1024px. Each page fills them itself: its form on the left,
 * its AuthShowcase (the WedHub logo and what the app does) on the right;
 * phones show the logo above the form (decision 89).
 */
export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <LandingHeader />
      {/* Fills the screen under the 64px header and sits in its middle. */}
      <div className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl content-center items-center gap-12 px-4 py-8 md:px-8 md:py-12 lg:grid-cols-2">
        {children}
      </div>
    </>
  );
}
