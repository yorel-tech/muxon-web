"use client";

import { usePathname, useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/organisms/app-shell";
import { CapabilitiesProvider } from "@/lib/capabilities-context";
import { TenantProvider, useTenant } from "@/lib/tenant-context";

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

function TenantShell({ children }: { children: React.ReactNode }) {
  const { activeTenant } = useTenant();

  return (
    <AppShell
      role="tenant"
      settingsHref="/tenant/administration"
      tenantSwitcher={<TenantSwitcherSelect />}
      tenantIdForSidebarCounts={activeTenant?.id ?? null}
    >
      <CapabilitiesProvider tenantId={activeTenant?.id}>{children}</CapabilitiesProvider>
    </AppShell>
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
      <TenantShell>{children}</TenantShell>
    </TenantProvider>
  );
}
