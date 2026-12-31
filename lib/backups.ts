import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import type { HeldRequest } from "@/lib/approvals";

/** The capability of an edition that backs up VMs. */
export const BACKUPS = "data.backup";

export const WEEKDAYS = [
  { value: "MONDAY", label: "Monday" },
  { value: "TUESDAY", label: "Tuesday" },
  { value: "WEDNESDAY", label: "Wednesday" },
  { value: "THURSDAY", label: "Thursday" },
  { value: "FRIDAY", label: "Friday" },
  { value: "SATURDAY", label: "Saturday" },
  { value: "SUNDAY", label: "Sunday" },
] as const;
export type Weekday = (typeof WEEKDAYS)[number]["value"];

/** How many hours can lie between backups. */
export const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12];

export interface BackupSchedule {
  kind: "HOURLY" | "DAILY" | "WEEKLY";
  everyHours?: number | null;
  /** Such as "02:30", in the time zone of each node. */
  time?: string | null;
  days?: Weekday[] | null;
}

export const KEEP = [
  { key: "keepLast", name: "last", label: "Newest backups" },
  { key: "keepHourly", name: "hourly", label: "Hourly" },
  { key: "keepDaily", name: "daily", label: "Daily" },
  { key: "keepWeekly", name: "weekly", label: "Weekly" },
  { key: "keepMonthly", name: "monthly", label: "Monthly" },
  { key: "keepYearly", name: "yearly", label: "Yearly" },
] as const;
export type KeepKey = (typeof KEEP)[number]["key"];

export type BackupRetention = { managedBy: "MUXON" | "STORAGE" } & Partial<
  Record<KeepKey, number | null>
>;

export interface BackupTarget {
  clusterId: string;
  storage: string;
  fleecingStorage?: string | null;
}

export interface BackupPolicyInput {
  name: string;
  enabled: boolean;
  schedule: BackupSchedule;
  retention: BackupRetention;
  targets: BackupTarget[];
  daysAfterDeletion: number;
}

export interface BackupPolicy extends Omit<BackupPolicyInput, "targets"> {
  id: string;
  targets: (BackupTarget & {
    clusterName: string;
    nextRunAt?: string | null;
    timeZones: string[];
    warning?: string | null;
    problem?: string | null;
  })[];
  vmCount: number;
  overdueCount: number;
  tenantCount: number;
}

export type VmBackupState = "NONE" | "WAITING" | "OK" | "OVERDUE";

export interface BackupPolicyVm {
  id: string;
  name: string;
  tenantId: string;
  tenantName: string;
  clusterName?: string | null;
  status: VmBackupState;
  reason?: string | null;
  lastBackupAt?: string | null;
  nextBackupAt?: string | null;
  lastError?: string | null;
  lastErrorAt?: string | null;
}

export interface BackupClusterSummary {
  id: string;
  name: string;
  checkedAt?: string | null;
  error?: string | null;
}

export interface BackupStorage {
  name: string;
  type: string;
  backupServer: boolean;
  totalBytes?: number | null;
  freeBytes?: number | null;
  /** Why it cannot be a target. */
  problem?: string | null;
  missingRights: string[];
}

/** A backup job that was set up in Proxmox. */
export interface OtherJob {
  id: string;
  enabled: boolean;
  schedule?: string | null;
  /** The same schedule for a policy, or null when a policy cannot have it. */
  policySchedule?: BackupSchedule | null;
  storage?: string | null;
  allGuests: boolean;
  pool?: string | null;
  retention?: Record<string, number> | null;
  comment?: string | null;
  vms: { id: string; name: string; tenantId: string; backedUpTwice: boolean }[];
}

export interface BackupCluster extends BackupClusterSummary {
  nodes: { name: string; timeZone?: string | null }[];
  warning?: string | null;
  storages: BackupStorage[];
  otherJobs: OtherJob[];
}

export interface BackupRules {
  policyIds: string[];
  defaultPolicyId?: string | null;
  allowNoPolicy: boolean;
  maxManualBackups?: number | null;
}

/** The policies that a tenant can use. */
export interface BackupOptions {
  policies: {
    id: string;
    name: string;
    enabled: boolean;
    schedule: BackupSchedule;
    retention: BackupRetention;
    datacenterAccessIds: string[];
  }[];
  defaultPolicyId?: string | null;
  allowNoPolicy: boolean;
  maxManualBackups: number;
}

export interface Backup {
  id: string;
  vmId: string;
  kind: "SCHEDULED" | "MANUAL";
  status: "CREATING" | "AVAILABLE" | "DELETING";
  madeAt: string;
  sizeBytes?: number | null;
  note?: string | null;
  expiresAt?: string | null;
  verified?: boolean | null;
  encrypted: boolean;
  cpus?: number | null;
  memoryMb?: number | null;
  diskMb?: number | null;
}

export interface VmBackups {
  status: VmBackupState;
  policyId?: string | null;
  policyName?: string | null;
  reason?: string | null;
  lastBackupAt?: string | null;
  nextBackupAt?: string | null;
  checkedAt?: string | null;
  /** Whether the storage cannot be read now. */
  outdated: boolean;
  excludedDisks?: number | null;
  retentionBy?: "MUXON" | "STORAGE" | null;
  maxManualBackups: number;
  backups: Backup[];
}

export interface DeletedVm {
  vmId: string;
  name: string;
  deletedAt: string;
  /** Null when the backup server decides. */
  backupsDeletedAt?: string | null;
  backups: Backup[];
}

export interface RestoreAsNew {
  name: string;
  tenantDatacenterGrantId: string;
  storageClass?: string;
  nics: { subnetId: string; securityGroupIds: string[] }[];
  backupPolicyId?: string;
  start: boolean;
  approvalNote?: string;
}

const tenantPath = (tenantId: string) => `/api/v1/tenants/${tenantId}`;

export const fetchBackupPolicies = () => apiGet<BackupPolicy[]>("/api/v1/backup-policies");
export const fetchBackupPolicyVms = (policyId: string) =>
  apiGet<BackupPolicyVm[]>(`/api/v1/backup-policies/${policyId}/vms`);
export const saveBackupPolicy = (policyId: string | null, body: BackupPolicyInput) =>
  policyId
    ? apiPut<BackupPolicy>(`/api/v1/backup-policies/${policyId}`, body)
    : apiPost<BackupPolicy>("/api/v1/backup-policies", body);
export const deleteBackupPolicy = (policyId: string) =>
  apiDelete<void>(`/api/v1/backup-policies/${policyId}`);

/** Every cluster with what Proxmox says now. One that does not answer has an `error`. */
export async function fetchBackupClusters(): Promise<BackupCluster[]> {
  const clusters = await apiGet<BackupClusterSummary[]>("/api/v1/backup-clusters");
  return Promise.all(
    clusters.map(async ({ id, name }) => {
      try {
        return await apiGet<BackupCluster>(`/api/v1/backup-clusters/${id}`);
      } catch (e) {
        const error = e instanceof Error ? e.message : "Unknown error";
        return { id, name, error, nodes: [], storages: [], otherJobs: [] };
      }
    })
  );
}

export const fetchBackupRules = (tenantId: string) =>
  apiGet<BackupRules>(`/api/v1/backup-rules/${tenantId}`);
export const saveBackupRules = (
  tenantId: string,
  rules: BackupRules & { applyToExisting: boolean }
) => apiPut<BackupRules>(`/api/v1/backup-rules/${tenantId}`, rules);

export const fetchBackupOptions = (tenantId: string) =>
  apiGet<BackupOptions>(`${tenantPath(tenantId)}/backup-policies`);
export const fetchVmBackups = (tenantId: string, vmId: string) =>
  apiGet<VmBackups>(`${tenantPath(tenantId)}/vms/${vmId}/backups`);
export const setVmBackupPolicy = (tenantId: string, vmId: string, policyId: string | null) =>
  apiPut<VmBackups>(`${tenantPath(tenantId)}/vms/${vmId}/backup-policy`, { policyId });
export const backUpVm = (
  tenantId: string,
  vmId: string,
  body: { note?: string; keepDays?: number }
) =>
  apiPost<{ backupId: string; jobId: string }>(`${tenantPath(tenantId)}/vms/${vmId}/backups`, body);
export const deleteBackup = (tenantId: string, backupId: string) =>
  apiDelete<{ backupId: string; jobId: string }>(`${tenantPath(tenantId)}/backups/${backupId}`);
export const restoreAsNew = (tenantId: string, backupId: string, body: RestoreAsNew) =>
  apiPost<{ vmId: string; jobId: string; approval?: HeldRequest }>(
    `${tenantPath(tenantId)}/backups/${backupId}/restore`,
    body
  );
export const restoreOver = (
  tenantId: string,
  vmId: string,
  body: { backupId: string; vmName: string; backUpFirst: boolean }
) => apiPost<{ vmId: string; jobId: string }>(`${tenantPath(tenantId)}/vms/${vmId}/restore`, body);
export const fetchDeletedVms = (tenantId: string) =>
  apiGet<DeletedVm[]>(`${tenantPath(tenantId)}/deleted-vm-backups`);

/** "a, b and c" */
function listed(parts: string[]): string {
  return parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function describeSchedule({ kind, everyHours, time, days }: BackupSchedule): string {
  if (kind === "HOURLY") return everyHours === 1 ? "Every hour" : `Every ${everyHours} hours`;
  if (kind === "DAILY") return `Every day at ${time}`;
  const names = WEEKDAYS.filter(({ value }) => days?.includes(value)).map(({ label }) => label);
  return `Every ${listed(names)} at ${time}`;
}

export function describeRetention(retention: BackupRetention): string {
  if (retention.managedBy === "STORAGE") return "The backup server decides";
  const parts = KEEP.flatMap(({ key, name }) => {
    const count = retention[key];
    if (!count) return [];
    return [key === "keepLast" ? `the newest ${count}` : `${count} ${name}`];
  });
  return `Keeps ${listed(parts)}`;
}

/** The minutes of a day at which a schedule starts, and on which days. */
function starts({ kind, everyHours, time, days }: BackupSchedule) {
  if (kind === "HOURLY") {
    const step = everyHours || 1;
    const minutes = Array.from({ length: Math.floor(24 / step) }, (_, i) => i * step * 60);
    return { minutes, days: null };
  }
  const [hour, minute] = (time ?? "").split(":").map(Number);
  return { minutes: [hour * 60 + minute], days: kind === "WEEKLY" ? (days ?? []) : null };
}

/** Whether two schedules ever start at the same time. */
export function startTogether(one: BackupSchedule, other: BackupSchedule): boolean {
  const [a, b] = [starts(one), starts(other)];
  return (
    a.minutes.some((minute) => b.minutes.includes(minute)) &&
    (!a.days || !b.days || a.days.some((day) => b.days!.includes(day)))
  );
}

/** The policies of a tenant that work in a datacenter, and the one that a new VM gets there. */
export function policiesFor(options: BackupOptions | null, datacenterAccessId: string | undefined) {
  const policies = (options?.policies ?? []).filter(({ datacenterAccessIds }) =>
    datacenterAccessIds.includes(datacenterAccessId ?? "")
  );
  const defaultId = policies.find(({ id }) => id === options?.defaultPolicyId)?.id ?? "";
  return { policies, defaultId };
}

export const BACKUP_STATE: Record<
  VmBackupState,
  { label: string; variant: "success" | "warning" | "info" | "secondary" }
> = {
  OK: { label: "Backed up", variant: "success" },
  WAITING: { label: "Waiting for the first backup", variant: "info" },
  OVERDUE: { label: "Overdue", variant: "warning" },
  NONE: { label: "No backups", variant: "secondary" },
};
