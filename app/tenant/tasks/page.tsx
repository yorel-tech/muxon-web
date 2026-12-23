"use client";

import { TasksPage } from "@/components/tasks/tasks-page";
import { useTenantId } from "@/lib/use-tenant-id";

export default function TenantTasksPage() {
  const { tenantId } = useTenantId();
  if (!tenantId) return null;

  return (
    <TasksPage
      endpoint={`/api/v1/tenants/${tenantId}/jobs`}
      description="Work that Muxon runs in the background on this tenant's VMs and content libraries."
    />
  );
}
