"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CollapsibleSidebar } from "@/components/ui/organisms/collapsible-sidebar";
import { Header } from "@/components/ui/organisms/header";
import { findNavLocation, type ConsoleRole } from "@/components/ui/organisms/navigation";
import { leaveIfSignedOut, signOut } from "@/lib/oidc";
import { useProductInfo } from "@/lib/product-info-context";
import { cn } from "@/lib/utils";

const HEADER_HEIGHT = 56;
const BANNER_HEIGHT = 48;

async function handleSignOut() {
  try {
    await signOut();
  } catch (error) {
    console.error("Error signing out:", error);
  }
}

/** Leaves the console when it is opened, or returned to, without a session, or when another tab ends it. */
function useLeaveWhenSignedOut() {
  useEffect(() => {
    void leaveIfSignedOut();
    const onStorage = (event: StorageEvent) => {
      if (event.newValue === null) void leaveIfSignedOut();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void leaveIfSignedOut();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
}

export interface AppShellProps {
  role: ConsoleRole;
  settingsHref: string;
  tenantSwitcher?: ReactNode;
  /** Shown in the header beside the user's name. */
  userStatus?: ReactNode;
  /** Shown under the header on every page, while there is something to say. */
  banner?: ReactNode;
  tenantIdForSidebarCounts?: string | null;
  children: ReactNode;
}

/**
 * Console frame shared by the system and tenant portals.
 * Core: full-width header with the sidebar below it.
 * Enterprise: full-height sidebar that carries the brand, with the header beside it.
 */
export function AppShell({
  role,
  settingsHref,
  tenantSwitcher,
  userStatus,
  banner,
  tenantIdForSidebarCounts,
  children,
}: AppShellProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const { isEnterprise, loading } = useProductInfo();
  const pathname = usePathname();
  const router = useRouter();
  useLeaveWhenSignedOut();
  const sidebarInset = isSidebarOpen ? "left-64" : "left-16";
  // The two editions place the chrome differently, so hold it back until the edition is known.
  const chromeVisibility = loading ? "invisible" : undefined;

  return (
    <div className="min-h-screen bg-app">
      <Header
        variant={isEnterprise ? "enterprise" : "core"}
        location={findNavLocation(role, pathname)}
        tenantSwitcher={tenantSwitcher}
        userStatus={userStatus}
        onSettingsClick={() => router.push(settingsHref)}
        onLogout={handleSignOut}
        className={cn(
          "fixed right-0 top-0 z-50 transition-[left] duration-200",
          isEnterprise ? sidebarInset : "left-0",
          chromeVisibility
        )}
      />
      {banner && (
        <div
          style={{ top: HEADER_HEIGHT, height: BANNER_HEIGHT }}
          className={cn(
            "fixed right-0 z-30 transition-[left] duration-200",
            sidebarInset,
            chromeVisibility
          )}
        >
          {banner}
        </div>
      )}
      <CollapsibleSidebar
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen((open) => !open)}
        userRole={role}
        isEnterprise={isEnterprise}
        tenantIdForSidebarCounts={tenantIdForSidebarCounts}
        topOffset={isEnterprise ? 0 : HEADER_HEIGHT}
        className={chromeVisibility}
      />
      <main
        className={cn(
          "console-main transition-[margin] duration-200",
          isSidebarOpen ? "ml-64" : "ml-16"
        )}
        style={{ paddingTop: HEADER_HEIGHT + (banner ? BANNER_HEIGHT : 0) }}
      >
        {children}
      </main>
    </div>
  );
}
