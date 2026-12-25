/** A group of VMs in one datacenter that belong together. Names follow the API. */
export interface Stack {
  id: string;
  name: string;
  description?: string | null;
  status: "ACTIVE" | "INACTIVE" | "DELETING";
  createdAt?: string;
  updatedAt?: string;
}
