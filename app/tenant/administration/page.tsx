"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { motion } from "framer-motion";
import { SlidersHorizontal, Cpu, Database, HardDrive, Activity, Loader2 } from "lucide-react";
import { LoadError } from "@/components/ui/molecules/load-error";
import { apiGet } from "@/lib/api";
import { useTenant } from "@/lib/tenant-context";
import { datacenterQuotas, type DatacenterQuota, type QuotaGrant } from "@/lib/quotas";

const CARDS = [
  { key: "vms", label: "Max VMs", icon: Database, tone: "primary" },
  { key: "vcpus", label: "Max vCPUs", icon: Cpu, tone: "primary" },
  { key: "memory", label: "Max Memory (GB)", icon: Activity, tone: "success" },
  { key: "storage", label: "Max Storage (GB)", icon: HardDrive, tone: "warning" },
] as const;

const TONES = {
  primary: {
    box: "bg-primary-50 dark:bg-primary-900/30",
    icon: "text-primary-600 dark:text-primary-400",
  },
  success: {
    box: "bg-success-50 dark:bg-success-900/30",
    icon: "text-success-600 dark:text-success-400",
  },
  warning: {
    box: "bg-warning-50 dark:bg-warning-900/30",
    icon: "text-warning-600 dark:text-warning-400",
  },
};

function TenantAdministration({ tenantId }: { tenantId: string }) {
  const [quotas, setQuotas] = useState<DatacenterQuota[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      // Core enforces quotas per datacenter, on the tenant's grant for it.
      const data = await apiGet<{ items?: QuotaGrant[] }>(
        `/api/v1/tenants/${tenantId}/datacenters?perPage=100`
      );
      setQuotas(datacenterQuotas(data?.items ?? []));
    } catch (error) {
      setQuotas([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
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

  if (loadError) {
    return <LoadError what="your quotas" message={loadError} onRetry={load} />;
  }

  return (
    <div className="w-full min-w-0 py-8">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-8"
      >
        <h1 className="text-2xl font-semibold tracking-tight text-content">Administration</h1>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1 }}
      >
        <Card>
          <CardHeader>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Quotas</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Current limits for your tenant in each datacenter (read-only). Contact your
              administrator to request changes.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            {quotas.length === 0 && (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Your tenant has no access to a datacenter yet.
              </p>
            )}
            {quotas.map((quota) => (
              <section key={quota.id} aria-label={quota.datacenter}>
                <h3 className="mb-3 text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {quota.datacenter}
                </h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {CARDS.map(({ key, label, icon: Icon, tone }) => (
                    <div
                      key={key}
                      className="flex items-center gap-3 p-4 rounded-lg bg-gray-50 dark:bg-gray-800"
                    >
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-lg ${TONES[tone].box}`}
                      >
                        <Icon className={`h-5 w-5 ${TONES[tone].icon}`} />
                      </div>
                      <div>
                        <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
                        <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                          {quota[key]}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                {quota.storageClasses.length > 0 && (
                  <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                    Storage by class:{" "}
                    {quota.storageClasses.map((c) => `${c.name} ${c.limit} GB`).join(", ")}
                  </p>
                )}
              </section>
            ))}
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

export default function TenantAdministrationPage() {
  const { activeTenant } = useTenant();
  return activeTenant ? (
    <TenantAdministration key={activeTenant.id} tenantId={activeTenant.id} />
  ) : null;
}
