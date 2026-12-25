import { apiGet } from "@/lib/api";

export type MetricRange = "hour" | "day" | "week";

export interface VmMetricSample {
  time: string;
  cpuPercent?: number | null;
  memoryUsedBytes?: number | null;
  memoryTotalBytes?: number | null;
  networkInBytesPerSecond?: number | null;
  networkOutBytesPerSecond?: number | null;
  diskReadBytesPerSecond?: number | null;
  diskWriteBytesPerSecond?: number | null;
}

export async function fetchVmMetrics(
  tenantId: string,
  vmId: string,
  range: MetricRange
): Promise<VmMetricSample[]> {
  const data = await apiGet<{ samples?: VmMetricSample[] }>(
    `/api/v1/tenants/${tenantId}/vms/${vmId}/metrics?range=${range}`
  );
  return data?.samples ?? [];
}
