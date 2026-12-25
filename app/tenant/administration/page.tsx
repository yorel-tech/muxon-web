"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { motion } from "framer-motion";
import { SlidersHorizontal, Cpu, Database, HardDrive, Activity, Loader2 } from "lucide-react";
import { LoadError } from "@/components/ui/molecules/load-error";
import { apiGet } from "@/lib/api";
import { useTenant } from "@/lib/tenant-context";

interface Quotas {
  vms?: number;
  vcpus?: number;
  memory?: number;
  storage?: number;
}

function TenantAdministration({ tenantName }: { tenantName: string }) {
  const [quotas, setQuotas] = useState<Quotas>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      // The slug names the tenant that is open. Core needs it when the user has more than one.
      const data = await apiGet<{ settings?: { quotas?: Quotas } }>(
        `/api/v1/tenants/current?slug=${encodeURIComponent(tenantName)}`
      );
      setQuotas(data?.settings?.quotas ?? {});
    } catch (error) {
      setQuotas({});
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [tenantName]);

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
              Current limits for your tenant (read-only). Contact your administrator to request
              changes.
            </p>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center gap-3 p-4 rounded-lg bg-gray-50 dark:bg-gray-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-50 dark:bg-primary-900/30">
                <Database className="h-5 w-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Max VMs</p>
                <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                  {quotas.vms ?? "—"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 rounded-lg bg-gray-50 dark:bg-gray-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-50 dark:bg-primary-900/30">
                <Cpu className="h-5 w-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Max vCPUs</p>
                <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                  {quotas.vcpus ?? "—"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 rounded-lg bg-gray-50 dark:bg-gray-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success-50 dark:bg-success-900/30">
                <Activity className="h-5 w-5 text-success-600 dark:text-success-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Max Memory (GB)</p>
                <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                  {quotas.memory ?? "—"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 rounded-lg bg-gray-50 dark:bg-gray-800">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning-50 dark:bg-warning-900/30">
                <HardDrive className="h-5 w-5 text-warning-600 dark:text-warning-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Max Storage (GB)</p>
                <p className="text-xl font-bold text-gray-900 dark:text-gray-100">
                  {quotas.storage ?? "—"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

export default function TenantAdministrationPage() {
  const { activeTenant } = useTenant();
  return activeTenant ? (
    <TenantAdministration key={activeTenant.id} tenantName={activeTenant.name} />
  ) : null;
}
