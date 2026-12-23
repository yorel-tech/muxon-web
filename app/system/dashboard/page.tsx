"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { TaskTable } from "@/components/tasks/task-table";
import { motion } from "framer-motion";
import { Loader2, RefreshCw } from "lucide-react";
import { AlertsCard, Alert } from "@/components/ui/organisms/alerts-card";
import { QuickActions } from "@/components/ui/organisms/quick-actions";
import { SummaryBand } from "@/components/ui/organisms/summary-band";
import { LoadError } from "@/components/ui/molecules/load-error";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { apiGet } from "@/lib/api";
import { isProviderUnreachable } from "@/lib/provider-status";
import { providerTypeLabel } from "@/lib/provider-type";
import type { Job, JobList } from "@/lib/jobs";
import type { Provider } from "@/types/provider";

interface SystemOverviewResponse {
  datacenterCount?: number;
  tenantCount?: number;
  tenantUserCount?: number;
  vmCount?: number;
}

const RECENT_JOB_COUNT = 10;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function SectionLoading() {
  return (
    <div className="flex items-center justify-center py-12">
      <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
    </div>
  );
}

export default function SystemDashboardPage() {
  const router = useRouter();
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [providersError, setProvidersError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [overview, setOverview] = useState<SystemOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await apiGet<SystemOverviewResponse>("/api/v1/system-overview");
      setOverview(data);
    } catch (e) {
      setOverviewError(e instanceof Error ? e.message : "Failed to load overview");
      setOverview(null);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadProviders = useCallback(async () => {
    setProvidersError(null);
    try {
      const data = await apiGet<{ items?: Provider[] }>("/api/v1/providers?perPage=200");
      setProviders(data?.items ?? []);
    } catch (e) {
      setProviders(null);
      setProvidersError(errorText(e));
    }
  }, []);

  const loadJobs = useCallback(async () => {
    setJobsError(null);
    try {
      const data = await apiGet<JobList>(`/api/v1/jobs?size=${RECENT_JOB_COUNT}`);
      setJobs(data?.jobs ?? []);
    } catch (e) {
      setJobs(null);
      setJobsError(errorText(e));
    }
  }, []);

  const loadAll = useCallback(() => {
    loadOverview();
    loadProviders();
    loadJobs();
  }, [loadOverview, loadProviders, loadJobs]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const formatCount = (n: number | undefined) => (typeof n === "number" ? n.toLocaleString() : "—");

  const alerts: Alert[] = (providers ?? [])
    .filter((provider) => isProviderUnreachable(provider.status))
    .map((provider) => ({
      id: provider.id,
      severity: "critical",
      title: `${provider.name} is unreachable`,
      message: "Muxon could not connect to this provider the last time it checked.",
      timestamp: provider.updatedAt ? `Updated ${formatDetailDate(provider.updatedAt)}` : "",
      source: providerTypeLabel(provider.type),
      action: {
        label: "View provider",
        onClick: () => router.push(`/system/providers/${provider.id}`),
      },
      dismissible: false,
    }));

  const handleAlertAction = (alertId: string) => {
    alerts.find((a) => a.id === alertId)?.action?.onClick();
  };

  const overviewValue = (count: number | undefined) =>
    overviewLoading ? "…" : String(formatCount(count));

  return (
    <div className="w-full min-w-0 py-8">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-8"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-content">System Dashboard</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-2">
              Overview of your cloud infrastructure
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Refresh"
              disabled={overviewLoading}
              onClick={loadAll}
              className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`h-5 w-5 text-gray-600 dark:text-gray-400 ${overviewLoading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>
      </motion.div>

      {overviewError && (
        <div className="mb-6 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-800 dark:border-error-900 dark:bg-error-950/40 dark:text-error-400">
          {overviewError}
        </div>
      )}

      <SummaryBand
        items={[
          { label: "Datacenters", value: overviewValue(overview?.datacenterCount) },
          { label: "Tenants", value: overviewValue(overview?.tenantCount) },
          { label: "Tenant users", value: overviewValue(overview?.tenantUserCount) },
          { label: "VMs", value: overviewValue(overview?.vmCount) },
        ]}
      />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="mb-6"
      >
        {providers ? (
          <AlertsCard alerts={alerts} onAction={handleAlertAction} />
        ) : (
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-content">Alerts & Notifications</h2>
            </CardHeader>
            <CardContent className="p-0">
              {providersError ? (
                <LoadError what="alerts" message={providersError} onRetry={loadProviders} />
              ) : (
                <SectionLoading />
              )}
            </CardContent>
          </Card>
        )}
      </motion.div>

      {/* Quick Actions - Single Row */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.4 }}
        className="mb-6"
      >
        <QuickActions />
      </motion.div>

      {/* Recent Activity - Full Width */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.5 }}
      >
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-content">Recent Activity</h2>
              <Link
                href="/system/tasks"
                className="text-sm font-medium text-accent-ink hover:underline"
              >
                View all tasks
              </Link>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {jobs ? (
              <TaskTable jobs={jobs} emptyMessage="No recent activity" />
            ) : jobsError ? (
              <LoadError what="recent activity" message={jobsError} onRetry={loadJobs} />
            ) : (
              <SectionLoading />
            )}
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
