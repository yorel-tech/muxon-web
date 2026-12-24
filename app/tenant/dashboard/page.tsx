"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { TaskTable } from "@/components/tasks/task-table";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { SummaryBand } from "@/components/ui/organisms/summary-band";
import { LoadError } from "@/components/ui/molecules/load-error";
import { RoleChangesCard } from "@/components/users/RoleChangesCard";
import { formatNumber } from "@/lib/capacity";
import { apiGet } from "@/lib/api";
import { useCapabilities } from "@/lib/capabilities-context";
import type { Job, JobList } from "@/lib/jobs";
import { useTenantId } from "@/lib/use-tenant-id";

interface TenantOverviewResponse {
  datacenterCount: number;
  userCount: number;
  vmCount: number;
}

const RECENT_JOB_COUNT = 10;

function RecentActivityCard({ tenantId }: { tenantId: string }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiGet<JobList>(
        `/api/v1/tenants/${tenantId}/jobs?size=${RECENT_JOB_COUNT}`
      );
      setJobs(data?.jobs ?? []);
    } catch (e) {
      setJobs(null);
      setError(e instanceof Error ? e.message : "Unknown error");
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-content">Recent Activity</h2>
          <Link
            href="/tenant/tasks"
            className="text-sm font-medium text-accent-ink hover:underline"
          >
            View all tasks
          </Link>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {jobs ? (
          <TaskTable jobs={jobs} emptyMessage="No recent activity" />
        ) : error ? (
          <LoadError what="recent activity" message={error} onRetry={load} />
        ) : (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function TenantDashboardPage() {
  const { tenantId } = useTenantId();
  const { can } = useCapabilities();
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

      {tenantId && (
        <div key={tenantId} className="mt-6 space-y-6">
          {can("user", "view") && <RoleChangesCard tenantId={tenantId} />}
          {can("vm", "view") && <RecentActivityCard tenantId={tenantId} />}
        </div>
      )}
    </div>
  );
}
