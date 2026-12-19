import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { TraditionalBackdrop } from "@/components/brand/TraditionalBackdrop";
import { Sidebar } from "@/components/layout/Sidebar";
import { SIDEBAR_COOKIE } from "@/components/layout/sidebar-cookie";
import { SidebarContent } from "@/components/layout/SidebarContent";
import { SidebarStateProvider } from "@/components/layout/sidebar-state";
import { WeddingBrandProvider } from "@/components/layout/wedding-brand";
import { readSession } from "@/lib/session";

/**
 * Organiser app shell: sidebar on desktop, top bar with a menu on smaller
 * screens, headed by the signed-in wedding. Only members of a wedding get in
 * (PRD F1): logged out → log in, unverified → verify, no wedding → create
 * one. proxy.ts already turned away requests without a session cookie.
 */
export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await readSession();
  if (!session) redirect("/login");
  if (!session.context.emailVerified) redirect("/verify");
  const { wedding, user, role } = session.result;
  if (!wedding) redirect("/wedding/new");

  const brand = {
    title: wedding.title,
    monogram: wedding.monogram,
    userName: user.name,
    role: role ?? "MANAGER",
  };
  // The desktop menu stays as the person left it (decision 101).
  const sidebarOpen = (await cookies()).get(SIDEBAR_COOKIE)?.value !== "closed";
  return (
    <WeddingBrandProvider brand={brand}>
      <SidebarStateProvider initialOpen={sidebarOpen}>
        {/* The traditional backdrop, softened (decision 98). */}
        <TraditionalBackdrop soft className="flex">
          <Sidebar brand={brand} />
          <SidebarContent>{children}</SidebarContent>
        </TraditionalBackdrop>
      </SidebarStateProvider>
    </WeddingBrandProvider>
  );
}
