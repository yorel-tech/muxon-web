"use client";

import { CostReportView } from "@/components/showback/CostReportView";
import { tenantReportPath } from "@/lib/showback";
import { useTenantId } from "@/lib/use-tenant-id";

export default function TenantCostsPage() {
  const { tenantId } = useTenantId();

  return (
    <CostReportView
      title="Monthly costs"
      description="What this tenant's VMs, disks and floating IPs cost each month. This is a report, not an invoice."
      reportPath={tenantId ? (month) => tenantReportPath(tenantId, month) : null}
    />
  );
}
