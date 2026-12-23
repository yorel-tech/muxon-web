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
