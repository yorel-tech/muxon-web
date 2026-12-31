import type { HeldRequest } from "@/lib/approvals";

export type BlueprintInputType =
  "string" | "integer" | "boolean" | "subnet" | "template" | "profile";

export type BlueprintInputValue = string | number | boolean;

/** A value that the person who deploys the blueprint provides. */
export interface BlueprintInput {
  name: string;
  type: BlueprintInputType;
  title?: string;
  description?: string;
  /** True when the blueprint gives no default. */
  required: boolean;
  secret: boolean;
  default?: BlueprintInputValue | null;
  options?: BlueprintInputValue[] | null;
  minimum?: number | null;
  maximum?: number | null;
  minLength?: number | null;
  maxLength?: number | null;
}

export interface Blueprint {
  id: string;
  name: string;
  description?: string;
  /** The blueprint in YAML. */
  definition: string;
  inputs: BlueprintInput[];
  createdAt?: string;
  updatedAt?: string;
}

export interface BlueprintWriteBody {
  name: string;
  description?: string;
  definition: string;
}

export interface BlueprintDeployBody {
  /** Of a published blueprint only. */
  version?: number;
  tenantDatacenterGrantId: string;
  stackName: string;
  description?: string;
  /** When the stack and its VMs expire. */
  expiresAt?: string;
  approvalNote?: string;
  inputs: Record<string, BlueprintInputValue>;
}

export interface BlueprintVm {
  /** Name of the VM's resource in the blueprint. */
  resource: string;
  id: string;
  name: string;
  status: "PENDING" | "ERROR";
  jobId?: string;
  error?: string;
}

export interface BlueprintDeployment {
  stackId: string;
  stackName: string;
  datacenterId: string;
  vms: BlueprintVm[];
  /** Set when the request waits for approval. Then there is no stack. */
  approval?: HeldRequest;
}
