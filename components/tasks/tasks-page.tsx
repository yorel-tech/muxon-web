"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { TaskTable } from "@/components/tasks/task-table";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { apiGet } from "@/lib/api";
import { isJobActive, type Job, type JobList } from "@/lib/jobs";

const MAX_TASKS = 200;
const REFRESH_INTERVAL_MS = 10_000;

export interface TasksPageProps {
  /** Job list endpoint. */
  endpoint: string;
  description: string;
}

/** Task history shared by the system and tenant consoles. */
export function TasksPage({ endpoint, description }: TasksPageProps) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setJobs(null);
  }, [endpoint]);

  useEffect(() => {
    // A response for a tenant that is no longer selected must not replace the current list.
    let current = true;
    setRefreshing(true);
    apiGet<JobList>(`${endpoint}?size=${MAX_TASKS}`)
      .then((data) => {
        if (!current) return;
        setJobs(data?.jobs ?? []);
        setTotal(data?.total ?? 0);
        setLoadError(null);
      })
      .catch((error) => {
        if (!current) return;
        setLoadError(error instanceof Error ? error.message : "Unknown error");
      })
      .finally(() => {
        if (current) setRefreshing(false);
      });
    return () => {
      current = false;
    };
  }, [endpoint, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const hasActiveTasks = jobs?.some(isJobActive) ?? false;
  useEffect(() => {
    if (!hasActiveTasks) return;
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [hasActiveTasks, reload]);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Tasks"
          description={description}
          actions={
            <Button variant="secondary" onClick={reload} disabled={refreshing}>
              <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          }
        />
        <DataRegion>
          {loadError ? (
            <LoadError what="tasks" message={loadError} onRetry={reload} />
          ) : !jobs ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : (
            <>
              <TaskTable jobs={jobs} emptyMessage="No tasks yet" withStatusTabs />
              {total > jobs.length && (
                <p className="mt-3 text-sm text-console-muted">
                  Showing the latest {jobs.length} of {total.toLocaleString()} tasks.
                </p>
              )}
            </>
          )}
        </DataRegion>
      </div>
    </div>
  );
}
