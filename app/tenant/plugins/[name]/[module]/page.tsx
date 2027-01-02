"use client";

import { PluginPage } from "@/components/plugins/PluginPage";
import { useTenant } from "@/lib/tenant-context";

export default function TenantPluginPage() {
  const { activeTenant } = useTenant();
  const tenant = activeTenant && {
    id: activeTenant.id,
    name: activeTenant.displayName || activeTenant.name,
  };
  return <PluginPage portal="tenant" tenant={tenant} />;
}
