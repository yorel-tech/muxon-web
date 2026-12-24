"use client";

import { useMemo } from "react";
import { Table, type Column, type TableSegment } from "@/components/ui/organisms/table";
import { Badge } from "@/components/ui/atoms/badge";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import {
  entityTypeLabel,
  formatDuration,
  isJobActive,
  jobDurationMs,
  jobName,
  type Job,
  type JobStatus,
} from "@/lib/jobs";

const STATUS_VARIANT: Record<JobStatus, "success" | "error" | "info" | "default"> = {
  PENDING: "default",
  RUNNING: "info",
  COMPLETED: "success",
  FAILED: "error",
  CANCELLED: "default",
};

/** Adds the displayed labels to a job, so that the table filter finds them. */
interface TaskRow extends Job {
  name: string;
  resourceType: string;
  durationMs: number | null;
}

function DateCell({ value }: { value: string | null }) {
  return <span className="tabular-nums text-console-muted">{formatDetailDate(value)}</span>;
}

const COLUMNS: Column<TaskRow>[] = [
  {
    key: "name",
    header: "Task",
    cell: (row) => <span className="font-medium text-content">{row.name}</span>,
    sortable: true,
  },
  {
    key: "entityName",
    header: "Resource",
    cell: (row) => (
      <div className="max-w-36" title={row.entityId}>
        <p
          className={`truncate text-content ${row.entityName ? "" : "font-mono text-xs leading-5"}`}
        >
          {row.entityName ?? row.entityId}
        </p>
        <p className="text-xs text-console-muted">{row.resourceType}</p>
      </div>
    ),
    sortable: true,
    sortValue: (row) => row.entityName ?? row.entityId,
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <div className="max-w-xs">
        <Badge variant={STATUS_VARIANT[row.status] ?? "default"}>
          {row.status.charAt(0) + row.status.slice(1).toLowerCase()}
          {row.status === "RUNNING" && row.progressPercentage > 0 && ` ${row.progressPercentage}%`}
        </Badge>
        {row.currentStep && (
          <p className="mt-1 whitespace-normal break-words text-xs text-console-muted">
            {row.currentStep}
          </p>
        )}
        {row.errorMessage && (
          <p className="mt-1 whitespace-normal break-words text-xs text-error-600">
            {row.errorMessage}
          </p>
        )}
      </div>
    ),
    sortable: true,
  },
  {
    key: "tasksDone",
    header: "Steps",
    cell: (row) => (
      <span className="tabular-nums text-console-muted">
        {row.taskCount > 0 ? `${row.tasksDone} of ${row.taskCount}` : "—"}
      </span>
    ),
    hiddenByDefault: true,
  },
  {
    key: "createdAt",
    header: "Queued",
    cell: (row) => <DateCell value={row.createdAt} />,
    sortable: true,
    hiddenByDefault: true,
  },
  {
    key: "startedAt",
    header: "Started",
    cell: (row) => <DateCell value={row.startedAt} />,
    sortable: true,
  },
  {
    key: "completedAt",
    header: "Stopped",
    cell: (row) => <DateCell value={row.completedAt} />,
    sortable: true,
  },
  {
    key: "durationMs",
    header: "Time taken",
    cell: (row) => (
      <span className="tabular-nums text-console-muted">
        {row.durationMs === null ? "—" : formatDuration(row.durationMs)}
      </span>
    ),
    sortable: true,
    sortValue: (row) => row.durationMs ?? -1,
  },
];

const SEGMENTS: TableSegment<TaskRow>[] = [
  { id: "all", label: "All", matches: () => true },
  { id: "active", label: "In progress", matches: isJobActive },
  { id: "completed", label: "Completed", matches: (row) => row.status === "COMPLETED" },
  { id: "failed", label: "Failed", matches: (row) => row.status === "FAILED" },
];

export interface TaskTableProps {
  jobs: Job[];
  emptyMessage: string;
  /** Shows the status tabs above the table. */
  withStatusTabs?: boolean;
  /** Leaves out the resource, for a list of tasks on one resource. */
  hideResource?: boolean;
}

const COLUMNS_WITHOUT_RESOURCE = COLUMNS.filter((column) => column.key !== "entityName");

export function TaskTable({
  jobs,
  emptyMessage,
  withStatusTabs = false,
  hideResource = false,
}: TaskTableProps) {
  const rows = useMemo<TaskRow[]>(() => {
    const now = Date.now();
    return jobs.map((job) => ({
      ...job,
      name: jobName(job.jobType),
      resourceType: entityTypeLabel(job.entityType),
      durationMs: jobDurationMs(job, now),
    }));
  }, [jobs]);

  return (
    <Table
      columns={hideResource ? COLUMNS_WITHOUT_RESOURCE : COLUMNS}
      data={rows}
      getRowId={(row: TaskRow) => row.id}
      itemLabel="tasks"
      segments={withStatusTabs ? SEGMENTS : undefined}
      emptyMessage={emptyMessage}
    />
  );
}
