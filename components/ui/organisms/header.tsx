"use client";

import { AnimatePresence, motion } from "framer-motion";
import { forwardRef, useRef, useState } from "react";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { BrandLockup } from "@/components/BrandLockup";
import { DecoCorner } from "@/components/DecoCorner";
import type { NavItem } from "@/components/ui/organisms/navigation";
import { useOnClickOutside } from "@/lib/use-on-click-outside";

export interface HeaderProps {
  /** `core` carries the logo. `enterprise` leaves the brand to the sidebar and adds the corner lines. */
  variant?: "core" | "enterprise";
  /** Current section and page, shown as a trail when the header has no logo. */
  location?: { group?: string; item: NavItem } | null;
  /** Optional slot rendered between the logo and the right-side actions (e.g. a tenant switcher). */
  tenantSwitcher?: React.ReactNode;
  /** Optional slot beside the user's name (e.g. a role that is about to end). */
  userStatus?: React.ReactNode;
  onSettingsClick?: () => void;
  onLogout?: () => void;
  className?: string;
}

export const Header = forwardRef<HTMLDivElement, HeaderProps>(
  (
    {
      variant = "core",
      location,
      tenantSwitcher,
      userStatus,
      onSettingsClick,
      onLogout,
      className = "",
    }: HeaderProps,
    ref
  ) => {
    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
    const { isAuthenticated, user } = useAuth();
    const userMenuRef = useRef<HTMLDivElement>(null);
    const isEnterprise = variant === "enterprise";
    const canShowUserMenu = isAuthenticated || Boolean(onSettingsClick) || Boolean(onLogout);
    const userDisplayName = user?.name ?? "User";

    useOnClickOutside(userMenuRef, () => setIsUserMenuOpen(false));

    return (
      <header ref={ref} className={cn("flex h-14 items-center console-bar border-b", className)}>
        {isEnterprise && <DecoCorner className="on-console-bar" />}
        <div
          className={cn(
            "relative flex w-full items-center justify-between gap-4 pl-5",
            isEnterprise ? "pr-[30px]" : "pr-4"
          )}
        >
          <div className="on-console-bar flex min-w-0 items-center gap-5">
            {isEnterprise ? (
              location && (
                <p className="hidden truncate text-sm text-console-muted md:block">
                  {location.group && (
                    <>
                      {location.group}
                      <span className="mx-2" aria-hidden>
                        /
                      </span>
                    </>
                  )}
                  <span className="font-medium text-content">{location.item.label}</span>
                </p>
              )
            ) : (
              <BrandLockup tone="theme" height={26} />
            )}
            {tenantSwitcher}
          </div>

          {/* Right: User menu */}
          <div className="flex items-center gap-1">
            {userStatus}
            {/* User profile menu */}
            {canShowUserMenu && (
              <div ref={userMenuRef} className="relative">
                <button
                  onClick={() => setIsUserMenuOpen((v) => !v)}
                  className="on-console-bar flex h-9 items-center gap-2 rounded-lg px-2 transition-colors hover:bg-sunken"
                  aria-label="User menu"
                  aria-expanded={isUserMenuOpen}
                >
                  {user?.avatar ? (
                    <img
                      src={user.avatar}
                      alt={userDisplayName}
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  ) : (
                    <div className="h-7 w-7 rounded-full bg-accent-soft flex items-center justify-center text-accent-ink text-xs font-semibold">
                      {userDisplayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="hidden sm:block text-sm font-medium text-content max-w-[120px] truncate">
                    {userDisplayName}
                  </span>
                  <ChevronDown size={14} className="text-console-muted" />
                </button>

                <AnimatePresence>
                  {isUserMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 mt-2 w-56 bg-surface rounded-lg border border-panel shadow-lg py-1 z-50"
                    >
                      {user?.email && (
                        <div className="px-4 py-2 border-b border-panel">
                          <p className="text-xs font-medium text-content truncate">
                            {userDisplayName}
                          </p>
                          <p className="text-xs text-console-muted truncate">{user?.email}</p>
                        </div>
                      )}
                      <button
                        className="flex items-center gap-2 w-full px-4 py-2 text-sm text-content hover:bg-sunken transition-colors"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          onSettingsClick?.();
                        }}
                      >
                        <Settings size={15} />
                        Settings
                      </button>
                      <div className="border-t border-panel my-1" />
                      <button
                        className="flex items-center gap-2 w-full px-4 py-2 text-sm text-error-600 hover:bg-error-50 transition-colors"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          onLogout?.();
                        }}
                      >
                        <LogOut size={15} />
                        Logout
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </header>
    );
  }
);

Header.displayName = "Header";
