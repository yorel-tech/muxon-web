import type { Lease } from "@/types/vm";

/** A group of VMs in one datacenter that belong together. Names follow the API. */
export interface Stack {
  id: string;
  name: string;
  description?: string | null;
  status: "ACTIVE" | "INACTIVE" | "DELETING";
  /** When the stack and its VMs expire. Null when they do not. */
  lease?: Lease | null;
  createdAt?: string;
  updatedAt?: string;
}
