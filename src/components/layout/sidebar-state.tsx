"use client";

import { createContext, useContext, useState } from "react";

import { SIDEBAR_COOKIE } from "@/components/layout/sidebar-cookie";

interface SidebarState {
  /** Whether the desktop menu is shown. */
  open: boolean;
  toggle: () => void;
}

const SidebarContext = createContext<SidebarState>({
  open: true,
  toggle: () => {},
});

/**
 * Shares whether the desktop menu is shown between the menu and its button
 * in the top bar, and remembers the choice for a year (decision 101).
 */
export function SidebarStateProvider({
  initialOpen,
  children,
}: {
  initialOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(initialOpen);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
  };
  return <SidebarContext value={{ open, toggle }}>{children}</SidebarContext>;
}

export function useSidebarState(): SidebarState {
  return useContext(SidebarContext);
}
