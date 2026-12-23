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

/** Datacenter as returned by `/api/v1/datacenters` and `/api/v1/datacenters/{id}`. */
export interface DatacenterDetail {
  id: string;
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  capacity?: DatacenterCapacity;
  settings?: {
    providerType?: string;
    vmClasses?: string[];
    storageClasses?: string[];
    networkDomains?: string[];
    providerSpecificSettings?: Record<string, unknown>;
  };
  metadata?: Record<string, string>;
  nodeCluster?: { id: string; name?: string };
  fabricNetworkCount?: number;
  publicIpPoolCount?: number;
  _links?: Link[];
}
