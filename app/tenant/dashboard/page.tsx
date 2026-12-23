"use client";

import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { SummaryBand } from "@/components/ui/organisms/summary-band";
import { LoadError } from "@/components/ui/molecules/load-error";
import { formatNumber } from "@/lib/capacity";
import { apiGet } from "@/lib/api";
import { useTenantId } from "@/lib/use-tenant-id";

interface TenantOverviewResponse {
  datacenterCount: number;
  userCount: number;
  vmCount: number;
}

export default function TenantDashboardPage() {
  const { tenantId } = useTenantId();
  const [overview, setOverview] = useState<TenantOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      setOverview(await apiGet<TenantOverviewResponse>(`/api/v1/tenants/${tenantId}/overview`));
    } catch (e) {
      setOverview(null);
      setLoadError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="w-full min-w-0 py-8 flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  const count = (n: number | undefined) => (typeof n === "number" ? formatNumber(n) : "—");

  return (
    <div className="w-full min-w-0 py-8">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-8"
      >
        <h1 className="text-2xl font-semibold tracking-tight text-content">Tenant Dashboard</h1>
      </motion.div>

      {loadError ? (
        <LoadError what="the tenant overview" message={loadError} onRetry={load} />
      ) : (
        <SummaryBand
          items={[
            { label: "Datacenters", value: count(overview?.datacenterCount) },
            { label: "Users", value: count(overview?.userCount) },
            { label: "VMs", value: count(overview?.vmCount) },
          ]}
        />
      )}
    </div>
  );
}
