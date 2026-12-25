/** VM as returned by `/api/v1/tenants/{tenantId}/vms`. Names follow the API. */
export interface Vm {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  power_state?: string | null;
  /** The job waiting or running on the VM. Null when the VM is not busy. */
  current_task?: VmTask | null;
  spec?: VmSpec | null;
  datacenter_name?: string | null;
  /** Where the VM runs. Only returned to system administrators. */
  node_name?: string | null;
  /** The hypervisor's own ID. Only returned to system administrators. */
  external_id?: string | null;
  ip_addresses?: string[] | null;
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
  compute?: { cpus?: number; memorySizeMb?: number; nestedVirtualization?: boolean };
  storage?: {
    disks?: { sizeMb: number; storageClass?: string; slot?: number }[];
    vmStorageClass?: string;
  };
  network?: { nics?: VmNic[] };
  os?: { type?: string; distribution?: string; version?: string };
}

export interface VmNic {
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
