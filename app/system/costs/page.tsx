"use client";

import { useEffect, useState } from "react";
import { CostReportView } from "@/components/showback/CostReportView";
import { Select } from "@/components/ui/atoms/select";
import { apiGet } from "@/lib/api";
import { platformReportPath } from "@/lib/showback";

type TenantOption = { id: string; name: string; displayName?: string };

export default function SystemCostsPage() {
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [tenantId, setTenantId] = useState("");

  useEffect(() => {
    apiGet<{ items?: TenantOption[] }>("/api/v1/tenants?perPage=200")
      .then((list) => setTenants(list.items ?? []))
      // The report itself still works, and its rows open a tenant.
      .catch(() => setTenants([]));
  }, []);

  const options = tenants.map((t) => ({ value: t.id, label: t.displayName || t.name }));
  // A tenant can have costs in the month and no longer be in the list.
  if (tenantId && !tenants.some((t) => t.id === tenantId)) {
    options.push({ value: tenantId, label: "Selected tenant" });
  }

  return (
    <CostReportView
      title="Monthly costs"
      description="What each tenant's VMs, disks and floating IPs cost each month. This is a report, not an invoice."
      reportPath={(month) =>
        tenantId ? `${platformReportPath(month)}?tenantId=${tenantId}` : platformReportPath(month)
      }
      onTenantSelect={tenantId ? undefined : setTenantId}
      filters={
        <Select
          aria-label="Tenant"
          placeholder=""
          value={tenantId}
          onChange={setTenantId}
          options={[{ value: "", label: "All tenants" }, ...options]}
        />
      }
    />
  );
}
