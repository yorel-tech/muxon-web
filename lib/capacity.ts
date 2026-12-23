import type { DatacenterCapacity } from "@/types/datacenter";

/** Share of capacity at which a resource is flagged as nearly full. */
export const NEAR_CAPACITY = 0.85;

export function usageRatio(used?: number, total?: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(Math.max((used ?? 0) / total, 0), 1);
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
