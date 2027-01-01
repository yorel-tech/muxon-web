import type { GrantGuarantee } from "@/lib/capacity";

/** The limits of a datacenter grant that Core enforces. */
export interface GrantLimits {
  maxVms?: number | null;
  maxCpus?: number | null;
  maxMemoryGb?: number | null;
  maxStorageGb?: number | null;
  storageClassLimitsGb?: Record<string, number> | null;
}

/** A tenant datacenter grant, as far as quotas need it. */
export interface QuotaGrant {
  id: string;
  datacenterId?: string;
  datacenter?: { id: string; name?: string };
  access?: boolean;
  limits?: GrantLimits | null;
  /** Only when the tenant has a guaranteed share of the limits. */
  guarantee?: GrantGuarantee | null;
  /** False in a datacenter with fewer than three servers. */
  placementGroupsAvailable?: boolean;
}

export interface DatacenterQuota {
  id: string;
  datacenter: string;
  vms: string;
  vcpus: string;
  memory: string;
  storage: string;
  storageClasses: { name: string; limit: number }[];
}

// Core treats a limit that is not set as unlimited, and 0 as "nothing".
const limit = (value: number | null | undefined) => (value == null ? "Unlimited" : String(value));

/** What the tenant may use in each datacenter it has access to. */
export function datacenterQuotas(grants: QuotaGrant[]): DatacenterQuota[] {
  return grants
    .filter((grant) => grant.access !== false)
    .map((grant) => ({
      id: grant.id,
      datacenter: grant.datacenter?.name ?? grant.datacenterId ?? grant.id,
      vms: limit(grant.limits?.maxVms),
      vcpus: limit(grant.limits?.maxCpus),
      memory: limit(grant.limits?.maxMemoryGb),
      storage: limit(grant.limits?.maxStorageGb),
      storageClasses: Object.entries(grant.limits?.storageClassLimitsGb ?? {})
        .map(([name, gb]) => ({ name, limit: gb }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.datacenter.localeCompare(b.datacenter));
}
