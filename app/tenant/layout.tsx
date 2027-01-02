"use client";

import { useEffect, useRef, type ReactElement } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { AppShell } from "@/components/ui/organisms/app-shell";
import { TaskResultBanner } from "@/components/tasks/TaskResultBanner";
import { TemporaryAccessBanner } from "@/components/users/TemporaryAccessBanner";
import { useAuth } from "@/lib/auth-context";
import { CapabilitiesProvider, useCapabilities } from "@/lib/capabilities-context";
import { UI_MODULES } from "@/lib/plugin-modules";
import { TenantProvider, useTenant } from "@/lib/tenant-context";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { useTemporaryRoles, type TemporaryRole } from "@/lib/use-temporary-roles";
import { VmTasksProvider, useVmTasks } from "@/lib/vm-tasks-context";

function TenantSwitcherSelect() {
  const { activeTenant, tenantList, setActiveTenant } = useTenant();
  const router = useRouter();

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selected = tenantList.find((t) => t.id === e.target.value) ?? null;
    setActiveTenant(selected);
    router.push("/tenant/dashboard");
  };

  return (
    <select
      aria-label="Active tenant"
      className="console-control h-9 min-w-[140px] max-w-[220px] truncate rounded-lg px-3 text-sm"
      value={activeTenant?.id ?? ""}
      onChange={handleChange}
    >
      <option value="" disabled>
        Select tenant
      </option>
      {tenantList.map((t) => (
        <option key={t.id} value={t.id}>
          {t.displayName || t.name}
        </option>
      ))}
    </select>
  );
}

/** Reminds users of a role they hold only for a while. */
function TemporaryRoleLabel({ role }: { role: TemporaryRole }) {
  return (
    <span
      className="on-console-bar flex h-8 items-center gap-2 rounded-lg bg-sunken px-3 text-sm font-medium text-content"
      title={`Temporary access, ends ${formatDetailDate(role.expiresAt)}`}
    >
      <Clock size={15} aria-hidden />
      {role.roleDescription}
    </span>
  );
}

/** Loads the user's capabilities again when a temporary role starts or ends. */
function useRefreshOnRoleChange(tenantId: string | undefined, roles: TemporaryRole[]) {
  const { refresh } = useCapabilities();
  const queryClient = useQueryClient();
  const roleNames = roles.map((role) => role.roleName).join();
  const seen = useRef({ tenantId, roleNames });

  useEffect(() => {
    const previous = seen.current;
    seen.current = { tenantId, roleNames };
    if (previous.tenantId === tenantId && previous.roleNames !== roleNames) {
      void refresh();
      void queryClient.invalidateQueries({ queryKey: UI_MODULES });
    }
  }, [tenantId, roleNames, refresh, queryClient]);
}

function TenantShell({ children }: { children: React.ReactNode }) {
  const { activeTenant } = useTenant();
  const { user, isAuthenticated } = useAuth();
  const { active, ending, ended, reload, dismissEnded } = useTemporaryRoles(
    isAuthenticated ? activeTenant?.id : undefined
  );
  useRefreshOnRoleChange(activeTenant?.id, active);
  const { results } = useVmTasks();
  const bannerRole = ending ?? ended;

  const banners: ReactElement[] = [];
  if (activeTenant && bannerRole) {
    banners.push(
      <TemporaryAccessBanner
        key={bannerRole.roleName}
        role={bannerRole}
        hasEnded={!ending}
        tenantId={activeTenant.id}
        tenantName={activeTenant.displayName || activeTenant.name}
        userId={user?.id}
        onExtended={reload}
        onDismiss={dismissEnded}
      />
    );
  }
  if (results.length > 0) banners.push(<TaskResultBanner key="task-results" />);

  return (
    <AppShell
      role="tenant"
      settingsHref="/tenant/administration"
      tenantSwitcher={<TenantSwitcherSelect />}
      userStatus={active.map((role) => (
        <TemporaryRoleLabel key={role.roleName} role={role} />
      ))}
      banners={banners}
      tenantIdForSidebarCounts={activeTenant?.id ?? null}
    >
      {children}
    </AppShell>
  );
}

function TenantConsole({ children }: { children: React.ReactNode }) {
  const { activeTenant } = useTenant();

  return (
    <CapabilitiesProvider tenantId={activeTenant?.id}>
      <VmTasksProvider tenantId={activeTenant?.id}>
        <TenantShell>{children}</TenantShell>
      </VmTasksProvider>
    </CapabilitiesProvider>
  );
}

export default function TenantLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/tenant/login";

  if (isLoginPage) {
    return <TenantProvider>{children}</TenantProvider>;
  }

  return (
    <TenantProvider>
      <TenantConsole>{children}</TenantConsole>
    </TenantProvider>
  );
}
