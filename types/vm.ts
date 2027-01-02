import type { VmGuarantee } from "@/lib/capacity";
import type { VmBackupState } from "@/lib/backups";
import type { DeviceKind, GroupState } from "@/lib/placement";

/** A group of actions that the blueprint of a VM can close. */
export type VmAction =
  | "RESIZE"
  | "DISKS"
  | "NETWORK_CARDS"
  | "DEVICES"
  | "SNAPSHOTS"
  | "ISO"
  | "PUBLISH_TEMPLATE"
  | "DELETE";

/** How a VM is backed up. */
export interface VmBackupSummary {
  status: VmBackupState;
  policy_id?: string | null;
  policy_name?: string | null;
  /** Why a VM with a policy is not backed up. */
  reason?: string | null;
  last_backup_at?: string | null;
  next_backup_at?: string | null;
}

/** VM as returned by `/api/v1/tenants/{tenantId}/vms`. Names follow the API. */
export interface Vm {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  power_state?: string | null;
  tenant_datacenter_grant_id?: string;
  /** The job waiting or running on the VM. Null when the VM is not busy. */
  current_task?: VmTask | null;
  /** What the user may not do because of the blueprint that the VM is from. */
  restricted_actions?: VmAction[] | null;
  /** The devices of the server that it has. Only the answer for one VM has them. */
  devices?: VmDevice[] | null;
  /** When the VM expires. Null when it does not. */
  lease?: Lease | null;
  /** How the VM is backed up. Null in an edition without backups. */
  backup?: VmBackupSummary | null;
  /** Null when the VM is in none. */
  /** Only when its tenant has a guaranteed share of its limits. */
  guarantee?: VmGuarantee | null;
  placement_group?: { id: string; name: string; state?: GroupState | null } | null;
  /** Whether Muxon may move the VM to another server while it runs. Always false with devices. */
  moveWhileRunning?: boolean | null;
  /** Whether the VM moves to another server when it is next stopped. */
  moveWaiting?: boolean | null;
  spec?: VmSpec | null;
  datacenter_name?: string | null;
  /** Where the VM runs. Only returned to system administrators. */
  node_name?: string | null;
  /** The hypervisor's own ID. Only returned to system administrators. */
  external_id?: string | null;
  ip_addresses?: string[] | null;
  /** Addresses of its network cards that the guest does not report. */
  missing_ip_addresses?: string[] | null;
  hostname?: string | null;
  content_item_id?: string | null;
  content_item_name?: string | null;
  attached_iso_item_ids?: string[] | null;
  attached_iso_names?: string[] | null;
  install_iso_content_item_id?: string | null;
  install_iso_name?: string | null;
  answer_file_format?: string | null;
  customization_status?: { phase?: string; message?: string | null } | null;
  tags?: string[] | null;
  metadata?: Record<string, string> | null;
  createdAt?: string;
  updatedAt?: string;
  started_at?: string | null;
  stopped_at?: string | null;
}

export interface Lease {
  expiresAt: string;
  expired: boolean;
  /** STACK when the VM follows the date of its stack. */
  source: "VM" | "STACK";
  renewals: number;
  /** When it is deleted. Null when it is kept. */
  deletesAt?: string | null;
}

export interface VmTask {
  id: string;
  jobType: string;
  status: "PENDING" | "RUNNING";
  progressPercentage: number;
  currentStep?: string | null;
  createdAt: string;
  startedAt?: string | null;
}

/** What was asked for when the VM was created. */
export interface VmSpec {
  compute?: {
    cpus?: number;
    memorySizeMb?: number;
    nestedVirtualization?: boolean;
    cpuType?: string | null;
  };
  /** Devices of the server, such as GPUs. */
  devices?: { type: string; count?: number }[] | null;
  storage?: { disks?: VmDisk[]; vmStorageClass?: string };
  network?: { nics?: VmNic[] };
  os?: { type?: string; distribution?: string; version?: string };
}

/** Set while a device is being added or removed. */
export type DeviceState = "adding" | "removing";

/** A device of the server that the VM has for itself. */
export interface VmDevice {
  /** Names it when it is removed. */
  slot: number;
  /** The name of its device type. */
  type: string;
  kind: DeviceKind;
  /** Whether it is a share of a card, which other VMs use as well. */
  shared?: boolean;
  state?: DeviceState | null;
}

export interface VmDisk {
  sizeMb: number;
  storageClass?: string;
  /** The device number on the VM. Absent means the position in the list. */
  slot?: number | null;
  /** A disk of an adopted VM that Muxon cannot resize or remove. */
  fixed?: boolean | null;
  state?: DeviceState | null;
}

export interface VmNic {
  slot?: number | null;
  state?: DeviceState | null;
  macAddress?: string | null;
  isPrimary?: boolean;
  subnetId?: string;
  network?: string;
  networkName?: string;
  ip_allocation?: string;
  ip_address?: string | null;
}

export interface VmSnapshot {
  id: string;
  name: string;
  description?: string | null;
  include_memory: boolean;
  status: "CREATING" | "AVAILABLE" | "DELETING" | "REVERTING" | "ERROR";
  /** Size the VM had when the snapshot was taken. */
  cpus?: number;
  memorySizeMb?: number;
  created_at: string;
}
