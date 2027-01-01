import type { Link } from "@/types/provider";

/** Totals are set by the operator. Used and available values are calculated by the backend. */
export interface DatacenterCapacity {
  totalCpus?: number;
  totalMemoryGb?: number;
  totalStorageGb?: number;
  availableCpus?: number;
  availableMemoryGb?: number;
  availableStorageGb?: number;
  usedCpus?: number;
  usedMemoryGb?: number;
  usedStorageGb?: number;
}

/** Latest reading from the hypervisors. Totals are what the online nodes report. */
export interface DatacenterUsage {
  totalCpus?: number;
  usedCpus?: number;
  cpuUsedPercent?: number;
  totalMemoryGb?: number;
  usedMemoryGb?: number;
  memoryUsedPercent?: number;
  totalStorageGb?: number;
  usedStorageGb?: number;
  storageUsedPercent?: number;
  measuredAt?: string;
}

export type DatacenterHealthStatus = "HEALTHY" | "DEGRADED" | "DOWN" | "MAINTENANCE" | "UNKNOWN";

export interface DatacenterHealth {
  status?: DatacenterHealthStatus;
  nodeCount?: number;
  readyNodeCount?: number;
  lastSeenAt?: string;
}

/** Datacenter as returned by `/api/v1/datacenters` and `/api/v1/datacenters/{id}`. */
export interface DatacenterDetail {
  id: string;
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  capacity?: DatacenterCapacity;
  /** Absent until the backend has read the provider. */
  usage?: DatacenterUsage;
  health?: DatacenterHealth;
  settings?: {
    providerType?: string;
    vmClasses?: string[];
    storageClasses?: string[];
    /** For new VMs that name none. */
    defaultStorageClass?: string;
    networkDomains?: string[];
    memoryOvercommitAllowed?: boolean;
    /** Memory that each server keeps for itself. Absent for the default. */
    hostMemoryMb?: number;
    providerSpecificSettings?: Record<string, unknown>;
  };
  metadata?: Record<string, string>;
  nodeCluster?: { id: string; name?: string };
  fabricNetworkCount?: number;
  publicIpPoolCount?: number;
  _links?: Link[];
}
