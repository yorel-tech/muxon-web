"use client";

import { use } from "react";
import { ManagedBlueprintPage } from "@/components/published-blueprints/ManagedBlueprintPage";
import { useTenantId } from "@/lib/use-tenant-id";

export default function PublishedBlueprintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { tenantId } = useTenantId();
  if (!tenantId) return null;
  return (
    <ManagedBlueprintPage id={id} tenantId={tenantId} backHref="/tenant/published-blueprints" />
  );
}
