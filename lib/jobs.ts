export type JobStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";

/** Background job as returned by `/api/v1/jobs` and `/api/v1/tenants/{id}/jobs`, newest first. */
export interface Job {
  id: string;
  jobType: string;
  status: JobStatus;
  entityType: string;
  entityId: string;
  /** Null when the resource no longer exists. */
  entityName: string | null;
  taskCount: number;
  tasksDone: number;
  /** 0 until the worker reports progress. */
  progressPercentage: number;
  /** What the worker is doing, when it says so. */
  currentStep: string | null;
  createdAt: string;
  /** Null until a worker starts the job. */
  startedAt: string | null;
  /** Null until the job ends. */
  completedAt: string | null;
  errorMessage?: string;
}

export interface JobList {
  jobs?: Job[];
  total?: number;
}

const JOB_NAMES: Record<string, string> = {
  VM_CREATE: "Create VM",
  VM_DELETE: "Delete VM",
  VM_START: "Start VM",
  VM_STOP: "Stop VM",
  VM_RESTART: "Restart VM",
  VM_SUSPEND: "Suspend VM",
  VM_RESUME: "Resume VM",
  VM_BACKUP_DELETE: "Delete VM backup",
  VM_RESTORE: "Restore VM",
  VM_SNAPSHOT: "Take VM snapshot",
  VM_SNAPSHOT_DELETE: "Delete VM snapshot",
  VM_SNAPSHOT_REVERT: "Revert VM to snapshot",
  VM_BACKUP: "Back up VM",
  VM_MIGRATE: "Move VM to another server",
  VM_RESIZE: "Resize VM",
  VM_ADD_DISK: "Add disk",
  VM_REMOVE_DISK: "Remove disk",
  VM_ADD_NIC: "Add network card",
  VM_REMOVE_NIC: "Remove network card",
  VM_ADD_DEVICE: "Add device",
  VM_REMOVE_DEVICE: "Remove device",
  VM_ATTACH_ISO: "Attach ISO",
  VM_DETACH_ISO: "Detach ISO",
  VM_PUBLISH_TEMPLATE: "Publish VM as template",
  VM_CONSOLE: "Open VM console",
  NODE_PROVISION: "Provision node",
  NODE_DECOMMISSION: "Decommission node",
  PROVIDER_SYNC: "Sync provider inventory",
  PROVIDER_STORAGE_SYNC: "Sync provider storage",
  CONTENT_LIBRARY_SYNC: "Sync content library",
  CONTENT_ITEM_FETCH: "Import content item",
  CONTENT_LIBRARY_REPLICATE: "Download content library",
  CONTENT_DATACENTER_REPLICATE: "Copy content to datacenter",
  CONTENT_DATACENTER_CLEANUP: "Delete content copies",
};

/** "CONTENT_LIBRARY" becomes "Content library"; short codes such as "VM" stay as they are. */
function humanize(code: string): string {
  if (code.length <= 3) return code;
  const words = code.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function jobName(jobType: string): string {
  return JOB_NAMES[jobType] ?? humanize(jobType);
}

export function entityTypeLabel(entityType: string): string {
  return humanize(entityType);
}

export function isJobActive(job: Pick<Job, "status">): boolean {
  return job.status === "PENDING" || job.status === "RUNNING";
}

/** Milliseconds from start to stop, or to `now` while the job runs. Null if it never started. */
export function jobDurationMs(job: Job, now: number): number | null {
  if (!job.startedAt) return null;
  if (!job.completedAt && !isJobActive(job)) return null;
  const end = job.completedAt ? Date.parse(job.completedAt) : now;
  return Math.max(0, end - Date.parse(job.startedAt));
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return "< 1 s";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
