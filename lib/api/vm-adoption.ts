import { ApiError, apiDelete, apiGet, apiPost } from "@/lib/api";

export type VmPowerState = "UNKNOWN" | "ON" | "OFF" | "SUSPENDED";

/** A VM on the hypervisor that Muxon does not manage. */
export interface UnmanagedVm {
  /** The hypervisor's ID of the VM, such as the Proxmox VMID. */
  externalId: string;
  name: string;
  nodeName?: string;
  powerState: VmPowerState;
  cpus: number;
  memoryMb: number;
  /** Why the VM cannot be adopted now. Empty when it can. */
  blockedReason?: string | null;
}

export interface AdoptedVm {
  id: string;
  externalId?: string;
  name: string;
  tenantId: string;
  tenantName?: string;
  status: string;
  powerState: VmPowerState;
  adoptedAt: string;
}

export interface AdoptVmRequest {
  externalId: string;
  tenantDatacenterGrantId: string;
  name?: string;
  storageClass?: string;
}

export interface TenantOption {
  id: string;
  name: string;
  displayName?: string;
}

/** What the adopt form needs to know about a tenant's access to the datacenter. */
export interface TenantAccess {
  grantId: string;
  /** True when the tenant has storage limits by class, so a class must be chosen. */
  storageClassRequired: boolean;
  storageClasses: string[];
}

export async function fetchUnmanagedVms(datacenterId: string): Promise<UnmanagedVm[]> {
  const data = await apiGet(`/api/v1/datacenters/${datacenterId}/unmanaged-vms`);
  return data?.items ?? [];
}

export async function fetchAdoptedVms(datacenterId: string): Promise<AdoptedVm[]> {
  const data = await apiGet(`/api/v1/datacenters/${datacenterId}/adopted-vms`);
  return data?.items ?? [];
}

export async function adoptVm(datacenterId: string, request: AdoptVmRequest): Promise<AdoptedVm> {
  return apiPost(`/api/v1/datacenters/${datacenterId}/adopted-vms`, request);
}

export async function releaseVm(datacenterId: string, vmId: string): Promise<void> {
  await apiDelete(`/api/v1/datacenters/${datacenterId}/adopted-vms/${vmId}`);
}

export async function fetchTenantOptions(): Promise<TenantOption[]> {
  const data = await apiGet("/api/v1/tenants?perPage=200");
  return Array.isArray(data) ? data : (data?.items ?? []);
}

/** Returns null when the tenant has no access to the datacenter, or it is turned off. */
export async function fetchTenantAccess(
  tenantId: string,
  datacenterId: string
): Promise<TenantAccess | null> {
  const path = `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}`;
  try {
    const grant = await apiGet(path);
    if (grant.access === false) return null;
    const storageClasses = await apiGet(`${path}/storage-classes`);
    return {
      grantId: grant.id,
      storageClassRequired: Object.keys(grant.limits?.storageClassLimitsGb ?? {}).length > 0,
      storageClasses: Array.isArray(storageClasses) ? storageClasses : [],
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
