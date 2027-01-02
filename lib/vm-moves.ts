import { apiGet, apiPatch, apiPost } from "@/lib/api";
import type { Named } from "@/lib/placement";
import type { QuotaGrant } from "@/lib/quotas";
import { formatMb } from "@/lib/vm";
import type { Vm, VmTask } from "@/types/vm";

/** When a VM can move: now, only once it is stopped, or not at all. */
export type MoveReadiness = "NOW" | "WHEN_STOPPED" | "NEVER";

export interface MoveTarget {
  node: Named;
  /** Why the VM cannot go there. Empty when it can. */
  reasons: string[];
  /** What should be met when possible, and would not be there. */
  brokenPreferences: string[];
}

export interface MoveTargets {
  state: MoveReadiness;
  reasons: string[];
  /** 0 when all disks are on shared storage. */
  localDiskBytes: number;
  currentNode?: Named | null;
  recommendedNodeId?: string | null;
  targets: MoveTarget[];
}

export type MoveState = "WAITING" | "RUNNING" | "DONE" | "FAILED" | "CANCELLED";

export interface VmMove {
  id: string;
  vmId: string;
  vmName?: string | null;
  tenantName?: string | null;
  fromNode?: Named | null;
  toNode?: Named | null;
  state: MoveState;
  cancelRequested?: boolean;
  localDiskBytes?: number | null;
  progressPercentage?: number | null;
  error?: string | null;
  /**
   * REPAIR when Muxon made it by itself, OUTSIDE when somebody made it at the hypervisor and Muxon
   * noticed it.
   */
  cause?: "ADMIN" | "REPAIR" | "OUTSIDE";
  requestedBy?: string | null;
  jobId?: string | null;
  createdAt: string;
  endedAt?: string | null;
}

const movesPath = (datacenterId: string) => `/api/v1/datacenters/${datacenterId}/vm-moves`;

export async function fetchMoves(datacenterId: string): Promise<VmMove[]> {
  return (await apiGet<{ items?: VmMove[] }>(movesPath(datacenterId))).items ?? [];
}

/** Asks the hypervisor, which can take a few seconds. */
export const fetchMoveTargets = (datacenterId: string, vmId: string) =>
  apiGet<MoveTargets>(`/api/v1/datacenters/${datacenterId}/vms/${vmId}/move-targets`);

export const moveVm = (
  datacenterId: string,
  move: { vmId: string; targetNodeId: string; when: "NOW" | "WHEN_STOPPED" }
) => apiPost<VmMove>(movesPath(datacenterId), move);

export const cancelMove = (datacenterId: string, moveId: string) =>
  apiPost<VmMove>(`${movesPath(datacenterId)}/${moveId}/cancel`);

export const setMoveWhileRunning = (tenantId: string, vmId: string, moveWhileRunning: boolean) =>
  apiPatch<Vm>(`/api/v1/tenants/${tenantId}/vms/${vmId}`, { moveWhileRunning });

/** The datacenter of a VM, which only knows the access of its tenant. */
export async function fetchDatacenterIdOfVm(
  tenantId: string,
  vm: Pick<Vm, "tenant_datacenter_grant_id">
): Promise<string> {
  const { items } = await apiGet<{ items?: QuotaGrant[] }>(
    `/api/v1/tenants/${tenantId}/datacenters?perPage=100`
  );
  const grant = items?.find(({ id }) => id === vm.tenant_datacenter_grant_id);
  const datacenterId = grant?.datacenterId ?? grant?.datacenter?.id;
  if (!datacenterId) throw new Error("The tenant has no access to the datacenter of this VM.");
  return datacenterId;
}

/** The server to preselect: the recommended one, or none when the VM fits on no other. */
export const suggestedTarget = ({ recommendedNodeId, targets }: MoveTargets): string =>
  targets.find(({ node, reasons }) => node.id === recommendedNodeId && reasons.length === 0)?.node
    .id ?? "";

/** What a move copies, in words. */
export const describeCopy = (bytes: number): string =>
  bytes > 0
    ? `${formatMb(Math.ceil(bytes / 1024 / 1024))} of local disk is copied to the new server. This takes a while and loads the network.`
    : "All disks are on shared storage, so only the memory is copied.";

/** Who wanted it. The user of the hypervisor for a move outside Muxon, where it is known. */
export const describeRequester = ({ cause, requestedBy }: Pick<VmMove, "cause" | "requestedBy">) =>
  cause === "OUTSIDE"
    ? `Outside Muxon${requestedBy ? ` (${requestedBy})` : ""}`
    : cause === "REPAIR"
      ? "Muxon (automatic repair)"
      : (requestedBy ?? "—");

export const isMoveOpen = ({ state }: Pick<VmMove, "state">) =>
  state === "WAITING" || state === "RUNNING";

export const MOVE_STATES: Record<MoveState, string> = {
  WAITING: "Waits until stopped",
  RUNNING: "Moving",
  DONE: "Done",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

/** A VM stays usable during a move: to stop, restart or delete it takes the move back. */
export const isMoving = (vm: { current_task?: Pick<VmTask, "jobType"> | null }) =>
  vm.current_task?.jobType === "VM_MIGRATE";

export const DO_NOT_MOVE_HELP =
  "Administrators can move VMs to another server while they run, which can pause a VM for a moment. Turn this on for software that does not tolerate a pause. The VM then only moves while it is stopped.";
export const DO_NOT_MOVE_DEVICES =
  "A VM with devices of its server cannot move while it runs, so this is always on.";
