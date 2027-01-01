import { apiGet, apiPut } from "@/lib/api";
import type { DatacenterCapacity, DatacenterDetail } from "@/types/datacenter";

/** Share of capacity at which a resource is flagged as nearly full. */
export const NEAR_CAPACITY = 0.85;

export function usageRatio(used?: number, total?: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(Math.max((used ?? 0) / total, 0), 1);
}

/**
 * Used and total amounts to show for a datacenter. Measured totals replace the ones an operator
 * typed in, which can be far from the real hardware. Without a reading, `used*` stays undefined.
 */
export function measuredCapacity({
  capacity,
  usage,
}: Pick<DatacenterDetail, "capacity" | "usage">): DatacenterCapacity {
  if (!usage) {
    return {
      totalCpus: capacity?.totalCpus,
      totalMemoryGb: capacity?.totalMemoryGb,
      totalStorageGb: capacity?.totalStorageGb,
    };
  }
  const { totalCpus, cpuUsedPercent } = usage;
  return {
    totalCpus,
    // Whole CPUs are too coarse for the bar of a small cluster.
    usedCpus:
      totalCpus !== undefined && cpuUsedPercent !== undefined
        ? (totalCpus * cpuUsedPercent) / 100
        : usage.usedCpus,
    totalMemoryGb: usage.totalMemoryGb,
    usedMemoryGb: usage.usedMemoryGb,
    totalStorageGb: usage.totalStorageGb,
    usedStorageGb: usage.usedStorageGb,
  };
}

export function isNearCapacity(capacity?: DatacenterCapacity): boolean {
  if (!capacity) return false;
  return [
    usageRatio(capacity.usedCpus, capacity.totalCpus),
    usageRatio(capacity.usedMemoryGb, capacity.totalMemoryGb),
    usageRatio(capacity.usedStorageGb, capacity.totalStorageGb),
  ].some((ratio) => ratio >= NEAR_CAPACITY);
}

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** Memory and storage arrive in GB. Large totals read better in TB. */
export function formatGb(gb: number): string {
  return gb >= 1024 ? `${formatNumber(gb / 1024)} TB` : `${formatNumber(gb)} GB`;
}

/** The capability of an edition with capacity policies and guarantees. */
export const GUARANTEES = "compute.guarantees";

/** Memory in MB, or CPUs. */
export interface CapacityAmounts {
  /** What the servers have. */
  installed: number;
  /** What VMs can have of it. */
  usable: number;
  /** What all VMs were given, running or not. */
  given: number;
  /** The limits of all tenants together. */
  limits: number;
  tenantsWithoutLimit: number;
  limitsExceedHardware: boolean;
  /** How much may be given out for each unit there is. Absent without a limit. */
  ratio?: number | null;
  // Enterprise only
  guaranteed?: number | null;
  guaranteedToVms?: number | null;
  /** What can still be guaranteed. */
  guaranteeable?: number | null;
}

export interface CapacitySummary {
  serverCount: number;
  spareServers: number;
  memory: CapacityAmounts;
  cpu: CapacityAmounts;
}

/** How much a datacenter may give out. Null is no limit. */
export interface CapacityPolicy {
  memoryRatio: number | null;
  cpuRatio: number | null;
  spareServers: number;
}

/** The part of its limits that a tenant always has. */
export interface GrantGuarantee {
  cpuPercent: number;
  memoryPercent: number;
  cpus: number;
  memoryMb: number;
  usedCpus: number;
  usedMemoryMb: number;
}

/** What a VM always has. */
export interface VmGuarantee {
  cpus: number;
  memoryMb: number;
  /** Whether it was set for this VM, and is not the share of its tenant. */
  ownCpus: boolean;
  ownMemory: boolean;
}

export const fetchCapacitySummary = (datacenterId: string) =>
  apiGet<CapacitySummary>(`/api/v1/datacenters/${datacenterId}/capacity-summary`);
export const fetchCapacityPolicy = (datacenterId: string) =>
  apiGet<CapacityPolicy>(`/api/v1/datacenters/${datacenterId}/capacity-policy`);
export const saveCapacityPolicy = (datacenterId: string, policy: CapacityPolicy) =>
  apiPut<CapacityPolicy>(`/api/v1/datacenters/${datacenterId}/capacity-policy`, policy);
export const saveGrantGuarantee = (
  tenantId: string,
  datacenterId: string,
  share: Pick<GrantGuarantee, "cpuPercent" | "memoryPercent">
) =>
  apiPut<GrantGuarantee>(
    `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/guarantee`,
    share
  );
/** Null gives the VM the share of its tenant. */
export const saveVmGuarantee = (
  tenantId: string,
  vmId: string,
  own: { cpus: number | null; memoryMb: number | null }
) => apiPut<VmGuarantee>(`/api/v1/tenants/${tenantId}/vms/${vmId}/guarantee`, own);

export type Resource = "memory" | "cpu";

/** An amount of a summary as people read it. */
export const formatAmount = (resource: Resource, value: number) =>
  resource === "memory"
    ? formatGb(value / 1024)
    : `${formatNumber(value)} ${value === 1 ? "CPU" : "CPUs"}`;

/** What the switch for memory overcommit does. */
export const OVERCOMMIT_HINT =
  "VMs on a server may then have more memory together than the server has. If they all use it at the same time, some of them get slow or are stopped.";

/** A number that someone typed, null for an empty field, and NaN for anything else. */
export const typedNumber = (text: string): number | null =>
  text.trim() === "" ? null : Number(text);

/** What the limits of all tenants add up to when one of them gets this limit. */
export function limitsWith(
  amounts: CapacityAmounts,
  previous: number | null | undefined,
  next: number | null
): number {
  return amounts.limits - (previous ?? 0) + (next ?? 0);
}

/**
 * What to know about a datacenter before setting the limit of a tenant. All values are in the unit
 * of the summary.
 */
export function describeLimit(
  resource: Resource,
  amounts: CapacityAmounts,
  previous: number | null | undefined,
  next: number | null
): { text: string; isWarning: boolean } {
  const { usable } = amounts;
  const others = limitsWith(amounts, previous, null);
  const total = limitsWith(amounts, previous, next);
  const servers = formatAmount(resource, usable);
  if (next !== null && total > usable) {
    return {
      isWarning: true,
      text: `The limits of all tenants are then ${formatAmount(resource, total)}, and the servers have ${servers} for VMs. Not all tenants can use their limit at the same time.`,
    };
  }
  return {
    isWarning: false,
    text: `The limits of other tenants leave ${formatAmount(resource, Math.max(0, usable - others))} of ${servers}.`,
  };
}

/** What a guaranteed percentage of a limit holds for the tenant, or what is wrong with it. */
export function describeShare(
  resource: Resource,
  {
    limit,
    percent,
    current,
    guaranteeable,
  }: {
    /** In the unit of the summary. */
    limit: number | null;
    percent: number | null;
    /** What the tenant has now. */
    current: number;
    guaranteeable: number | null | undefined;
  }
): { text: string; isWarning: boolean } {
  if (percent !== null && !(Number.isInteger(percent) && percent >= 0 && percent <= 100)) {
    return { text: "Enter a whole number from 0 to 100.", isWarning: true };
  }
  const possible =
    guaranteeable == null
      ? ""
      : ` Up to ${formatAmount(resource, guaranteeable + current)} can be held.`;
  if (!percent) return { text: `Nothing is held for the tenant.${possible}`, isWarning: false };
  if (!limit) return { text: "A guarantee needs a limit.", isWarning: true };
  const held = (limit * percent) / 100;
  return {
    text: `${formatAmount(resource, held)} will be held for the tenant.${possible}`,
    isWarning: guaranteeable != null && held > guaranteeable + current,
  };
}

/** What is wrong with a capacity policy, or null. The API checks the rest. */
export function policyProblem(
  { memoryRatio, cpuRatio, spareServers }: CapacityPolicy,
  serverCount: number | undefined
): string | null {
  const within = (value: number | null, most: number) =>
    value === null || (value >= 1 && value <= most);
  if (!within(memoryRatio, 2)) return "The memory ratio is between 1 and 2.";
  if (!within(cpuRatio, 16)) return "The CPU ratio is between 1 and 16.";
  if (!Number.isInteger(spareServers) || spareServers < 0) return "Enter a number of servers.";
  if (serverCount && spareServers >= serverCount) return "At least one server has to be left.";
  return null;
}

/** The guarantee of a VM in words, such as "2 CPUs, set for this VM". */
export const describeVmGuarantee = (resource: Resource, value: number, isOwn: boolean) =>
  `${formatAmount(resource, value)}, ${isOwn ? "set for this VM" : "the share of the tenant"}`;

/** What is wrong with an own guarantee of a VM, or null. */
export function ownGuaranteeProblem(
  own: { cpus: number | null; memoryMb: number | null },
  size: { cpus: number; memoryMb: number }
): string | null {
  const within = (value: number | null, most: number) =>
    value === null || (value >= 0 && value <= most);
  if (!within(own.cpus, size.cpus)) return "The guaranteed CPUs are at most the CPUs of the VM.";
  if (!within(own.memoryMb, size.memoryMb) || !Number.isInteger(own.memoryMb ?? 0))
    return "The guaranteed memory is at most the memory of the VM.";
  return null;
}

/** What a tenant has guaranteed in a datacenter and what its VMs use of it. */
export const describeGrantGuarantee = (guarantee: GrantGuarantee) =>
  [
    guarantee.cpuPercent > 0 &&
      `${formatAmount("cpu", guarantee.cpus)} (${formatNumber(guarantee.usedCpus)} used)`,
    guarantee.memoryPercent > 0 &&
      `${formatAmount("memory", guarantee.memoryMb)} of memory (${formatAmount("memory", guarantee.usedMemoryMb)} used)`,
  ]
    .filter(Boolean)
    .join(", ") || "None";
