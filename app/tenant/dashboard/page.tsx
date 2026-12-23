"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { SummaryBand, type SummaryItem } from "@/components/ui/organisms/summary-band";
import { formatNumber } from "@/lib/capacity";
import { AlertsCard, Alert } from "@/components/ui/organisms/alerts-card";
import { apiGet } from "@/lib/api";
import { useTenantId } from "@/lib/use-tenant-id";

interface QuotaUsage {
  vms: { used: number; limit: number };
  vcpus: { used: number; limit: number };
  memoryGb: { used: number; limit: number };
  storageGb: { used: number; limit: number };
}

interface TenantOverviewResponse {
  datacenterCount?: number;
  userCount?: number;
  vmCount?: number;
}

const placeholderAlerts: Alert[] = [
  {
    id: "1",
    severity: "info",
    title: "Welcome",
    message: "Your tenant dashboard shows resource usage and quotas.",
    timestamp: "Just now",
    source: "system",
    dismissible: true,
  },
];

/** A limit of zero means the tenant has no quota for that resource. */
function quotaItem(label: string, quota: { used: number; limit: number }): SummaryItem {
  if (quota.limit <= 0) return { label, value: formatNumber(quota.used) };
  return {
    label,
    value: formatNumber(quota.used),
    hint: `of ${formatNumber(quota.limit)}`,
    usage: { used: quota.used, total: quota.limit },
  };
}

export default function TenantDashboardPage() {
  const { tenantId } = useTenantId();
  const [quota, setQuota] = useState<QuotaUsage>({
    vms: { used: 0, limit: 0 },
    vcpus: { used: 0, limit: 0 },
    memoryGb: { used: 0, limit: 0 },
    storageGb: { used: 0, limit: 0 },
  });
  const [alerts, setAlerts] = useState<Alert[]>(placeholderAlerts);
  const [loading, setLoading] = useState(true);
  const [tenantOverview, setTenantOverview] = useState<TenantOverviewResponse | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!tenantId) {
        setLoading(false);
        return;
      }
      try {
        const [overviewRes, tenantRes] = await Promise.all([
          apiGet<TenantOverviewResponse>(`/api/v1/tenants/${tenantId}/overview`).catch(
            (): TenantOverviewResponse => ({})
          ),
          apiGet<{ settings?: { quotas?: Record<string, number> } }>(
            `/api/v1/tenants/${tenantId}`
          ).catch((): { settings?: { quotas?: Record<string, number> } } => ({})),
        ]);
        setTenantOverview(overviewRes);
        const vmsTotal = typeof overviewRes.vmCount === "number" ? overviewRes.vmCount : 0;
        const quotas = tenantRes?.settings?.quotas ?? {};
        setQuota({
          vms: { used: vmsTotal, limit: quotas.vms ?? 0 },
          vcpus: { used: 0, limit: quotas.vcpus ?? 0 },
          memoryGb: { used: 0, limit: quotas.memory ?? 0 },
          storageGb: { used: 0, limit: quotas.storage ?? 0 },
        });
      } catch {
        setQuota((q) => q);
      } finally {
        setLoading(false);
      }
    };
    setLoading(true);
    load();
  }, [tenantId]);

  const handleDismissAlert = (id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  };

  const pct = (used: number, limit: number) => (limit > 0 ? Math.round((used / limit) * 100) : 0);

  if (loading) {
    return (
      <div className="w-full min-w-0 py-8 flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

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

      <SummaryBand
        items={[
          { label: "Datacenters", value: String(tenantOverview?.datacenterCount ?? 0) },
          { label: "Users", value: String(tenantOverview?.userCount ?? 0) },
          quotaItem("VMs", quota.vms),
          quotaItem("vCPUs", quota.vcpus),
          quotaItem("Memory (GB)", quota.memoryGb),
          quotaItem("Storage (GB)", quota.storageGb),
        ]}
      />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
      >
        <AlertsCard alerts={alerts} onDismiss={handleDismissAlert} onAction={() => {}} />
      </motion.div>
    </div>
  );
}
