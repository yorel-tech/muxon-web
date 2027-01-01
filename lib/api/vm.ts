import { apiDelete, apiGet, apiPost } from "@/lib/api";
import type { HeldRequest } from "@/lib/approvals";
import type { JobList } from "@/lib/jobs";
import type { VmPowerAction } from "@/lib/vm-power";
import type { VmPublishTemplateBody, VmPublishTemplateResponse } from "@/types/content-library";
import type { Vm, VmSnapshot } from "@/types/vm";

/** Answer to a request that a background job carries out; `operation_id` is the job's ID. */
export interface VmOperationResponse {
  operation_id: string;
  message?: string;
  /** Set when the request waits for approval. Then there is no job. */
  approval?: HeldRequest;
}

export async function fetchVms(tenantId: string): Promise<Vm[]> {
  const data = await apiGet<{ items?: Vm[] }>(`/api/v1/tenants/${tenantId}/vms`);
  return data?.items ?? [];
}

export async function fetchVm(tenantId: string, vmId: string): Promise<Vm> {
  return apiGet<Vm>(`/api/v1/tenants/${tenantId}/vms/${vmId}`);
}

/** Starts, stops, restarts or deletes a VM. */
export async function runVmPowerAction(
  tenantId: string,
  vmId: string,
  action: VmPowerAction
): Promise<VmOperationResponse> {
  const path = `/api/v1/tenants/${tenantId}/vms/${vmId}`;
  return action === "delete" ? apiDelete(path) : apiPost(`${path}/${action}`);
}

/** The latest jobs on a VM, newest first. */
export async function fetchVmJobs(tenantId: string, vmId: string, size: number): Promise<JobList> {
  return apiGet<JobList>(`/api/v1/tenants/${tenantId}/jobs?entityId=${vmId}&size=${size}`);
}

export async function attachIsoToVm(
  tenantId: string,
  vmId: string,
  contentItemId: string
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/attach-iso`, {
    content_item_id: contentItemId,
  });
}

/** Takes the ISO a VM was installed from out of its drive. */
export async function detachInstallIso(
  tenantId: string,
  vmId: string
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/detach-iso`, {
    device_name: "install",
  });
}

export async function publishVmAsTemplate(
  tenantId: string,
  vmId: string,
  body: VmPublishTemplateBody
): Promise<VmPublishTemplateResponse> {
  return apiPost<VmPublishTemplateResponse>(
    `/api/v1/tenants/${tenantId}/vms/${vmId}/publish-as-template`,
    body
  );
}

export async function addVmDisk(
  tenantId: string,
  vmId: string,
  disk: { sizeMb: number; storageClass?: string; approvalNote?: string }
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/disks`, disk);
}

export async function removeVmDisk(
  tenantId: string,
  vmId: string,
  slot: number
): Promise<VmOperationResponse> {
  return apiDelete<VmOperationResponse>(`/api/v1/tenants/${tenantId}/vms/${vmId}/disks/${slot}`);
}

export async function addVmNic(
  tenantId: string,
  vmId: string,
  nic: { subnetId: string; securityGroupIds?: string[] }
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/nics`, nic);
}

export async function removeVmNic(
  tenantId: string,
  vmId: string,
  slot: number
): Promise<VmOperationResponse> {
  return apiDelete<VmOperationResponse>(`/api/v1/tenants/${tenantId}/vms/${vmId}/nics/${slot}`);
}

export async function addVmDevice(
  tenantId: string,
  vmId: string,
  type: string
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/devices`, { type });
}

export async function removeVmDevice(
  tenantId: string,
  vmId: string,
  slot: number
): Promise<VmOperationResponse> {
  return apiDelete<VmOperationResponse>(`/api/v1/tenants/${tenantId}/vms/${vmId}/devices/${slot}`);
}

/** The storage classes that the tenant can use in a datacenter. */
export async function fetchVmStorageClasses(
  tenantId: string,
  datacenterId: string
): Promise<string[]> {
  const data = await apiGet<string[] | { items?: string[] }>(
    `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/storage-classes`
  );
  return (Array.isArray(data) ? data : (data?.items ?? [])).filter(Boolean);
}

/** Only what changes is sent. A disk is named by its slot. */
export interface VmResizeBody {
  cpus?: number;
  memorySizeMb?: number;
  disks?: { slot: number; sizeMb: number }[];
  approvalNote?: string;
}

export async function resizeVm(
  tenantId: string,
  vmId: string,
  body: VmResizeBody
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/resize`, body);
}

export async function fetchVmSnapshots(tenantId: string, vmId: string): Promise<VmSnapshot[]> {
  const data = await apiGet<{ items?: VmSnapshot[] }>(
    `/api/v1/tenants/${tenantId}/vms/${vmId}/snapshots`
  );
  return data?.items ?? [];
}

export async function createVmSnapshot(
  tenantId: string,
  vmId: string,
  body: { name: string; description?: string; include_memory: boolean }
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/snapshots`, body);
}

export async function revertVmSnapshot(
  tenantId: string,
  vmId: string,
  snapshotId: string
): Promise<VmOperationResponse> {
  return apiPost(`/api/v1/tenants/${tenantId}/vms/${vmId}/snapshots/${snapshotId}/revert`);
}

export async function deleteVmSnapshot(
  tenantId: string,
  vmId: string,
  snapshotId: string
): Promise<VmOperationResponse> {
  return apiDelete(`/api/v1/tenants/${tenantId}/vms/${vmId}/snapshots/${snapshotId}`);
}
