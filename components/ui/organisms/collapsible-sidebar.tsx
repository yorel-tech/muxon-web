"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { EnterpriseCrest } from "@/components/EnterpriseCrest";
import {
  isNavItemActive,
  useNavigation,
  type ConsoleRole,
  type NavItem,
} from "@/components/ui/organisms/navigation";
import { useSidebarCounts } from "@/lib/use-sidebar-counts";
import { useWaitingApprovals } from "@/lib/use-waiting-approvals";
import { cn } from "@/lib/utils";

export interface CollapsibleSidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  userRole: ConsoleRole;
  /** Resolved tenant UUID for the VM counts and the pages of plugins in the tenant portal (optional). */
  tenantIdForSidebarCounts?: string | null;
  /** Enterprise runs the sidebar full height and carries the brand at the top. */
  isEnterprise?: boolean;
  /** Pixel offset from the top (e.g. header height). */
  topOffset?: number;
  className?: string;
}

export function CollapsibleSidebar({
  isOpen,
  onToggle,
  userRole,
  tenantIdForSidebarCounts = null,
  isEnterprise = false,
  topOffset = 0,
  className,
}: CollapsibleSidebarProps) {
  const pathname = usePathname();
  const navigation = useNavigation(userRole, tenantIdForSidebarCounts);
  const { counts } = useSidebarCounts(userRole, isOpen, tenantIdForSidebarCounts);

  const approvals = useWaitingApprovals(userRole, tenantIdForSidebarCounts);

  const badges: Record<string, number> = {
    approvals,
    ...(userRole === "system"
      ? { users: counts.users, tenants: counts.tenants }
      : { vms: counts.vms }),
  };

  const renderItem = (item: NavItem) => {
    const active = isNavItemActive(pathname, item);
    const Icon = item.icon;
    const badge = badges[item.id];

    return (
      <li key={item.id}>
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          aria-label={isOpen ? undefined : item.label}
          title={isOpen ? undefined : item.label}
          className={cn(
            "flex h-9 items-center gap-3 rounded-lg text-sm font-medium transition-colors",
            isOpen ? "px-3" : "justify-center",
            active
              ? "bg-sidebar-active text-sidebar-active-fg"
              : "text-sidebar-item hover:bg-sidebar-hover"
          )}
        >
          <Icon
            size={18}
            strokeWidth={1.75}
            aria-hidden
            className={cn(
              "shrink-0",
              active
                ? isEnterprise
                  ? "text-sidebar-badge-fg"
                  : "text-sidebar-active-fg"
                : "text-sidebar-item-muted"
            )}
          />
          {isOpen && <span className="truncate">{item.label}</span>}
          {isOpen && badge > 0 && (
            <span className="ml-auto text-xs font-medium tabular-nums text-sidebar-badge-fg">
              {badge}
            </span>
          )}
        </Link>
      </li>
    );
  };

  return (
    <aside
      style={{ top: topOffset, width: isOpen ? 256 : 64 }}
      className={cn(
        "fixed bottom-0 left-0 z-40 flex flex-col border-r border-nav bg-sidebar transition-[width] duration-200",
        className
      )}
    >
      {isEnterprise && (
        <div
          className={cn(
            "flex h-[72px] shrink-0 items-center gap-3",
            isOpen ? "px-5" : "justify-center"
          )}
        >
          <EnterpriseCrest size={36} />
          {isOpen && (
            <div className="min-w-0">
              <p className="font-display text-base font-bold leading-5 text-sidebar-active-fg">
                Muxon
              </p>
              <p className="text-[10px] font-semibold uppercase leading-4 tracking-[0.2em] text-sidebar-badge-fg">
                Enterprise
              </p>
            </div>
          )}
        </div>
      )}

      <nav
        aria-label={userRole === "system" ? "System console" : "Tenant console"}
        className={cn(
          "flex-1 overflow-y-auto pb-4",
          isOpen ? "px-3" : "px-2",
          !isEnterprise && "pt-4"
        )}
      >
        {navigation.map((group, index) => (
          <div key={group.id} className={index > 0 ? "mt-5" : undefined}>
            {group.label &&
              (isOpen ? (
                <p className="mb-1.5 px-3 text-xs font-medium text-sidebar-item-muted">
                  {group.label}
                </p>
              ) : (
                <div className="mx-3 mb-3 border-t border-sidebar-border" />
              ))}
            <ul className="space-y-0.5">{group.items.map(renderItem)}</ul>
          </div>
        ))}
      </nav>

      <div className={cn("shrink-0 border-t border-sidebar-border py-2", isOpen ? "px-3" : "px-2")}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-label={isOpen ? "Collapse sidebar" : "Expand sidebar"}
          className={cn(
            "flex h-9 w-full items-center gap-3 rounded-lg text-sm text-sidebar-item-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-item",
            isOpen ? "px-3" : "justify-center"
          )}
        >
          {isOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          {isOpen && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
