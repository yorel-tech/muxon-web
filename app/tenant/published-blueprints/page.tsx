"use client";

import { ManagedBlueprints } from "@/components/published-blueprints/ManagedBlueprints";
import { useTenantId } from "@/lib/use-tenant-id";

export default function PublishedBlueprintsPage() {
  const { tenantId } = useTenantId();
  if (!tenantId) return null;
  return (
    <ManagedBlueprints key={tenantId} tenantId={tenantId} href="/tenant/published-blueprints" />
  );
}
