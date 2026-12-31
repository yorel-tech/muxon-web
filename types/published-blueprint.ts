import type { BlueprintInput, BlueprintInputValue } from "@/types/blueprint";
import type { VmAction } from "@/types/vm";

export type BlueprintOwner = "PLATFORM" | "TENANT";

export interface FormSection {
  title: string;
  description?: string | null;
  /** Names of inputs. */
  inputs: string[];
}

/** Shows an input only while another one has a value. */
export interface FormCondition {
  input: string;
  when: string;
  equalTo: BlueprintInputValue;
}

/** How the request form shows the inputs. Inputs that no section names follow at the end. */
export interface BlueprintForm {
  sections: FormSection[];
  conditions: FormCondition[];
}

/** What a version fixes, and what the draft of the next one holds. */
export interface BlueprintContent {
  definition: string;
  form: BlueprintForm;
  allowedActions: VmAction[];
}

export interface ManagedBlueprintItem {
  id: string;
  name: string;
  description?: string | null;
  /** The version that is offered. */
  latestVersion?: number | null;
  draftChanged: boolean;
  stacks: number;
  sharedWithAll: boolean;
  sharedWith: number;
  waitingRequestId?: string | null;
  updatedAt: string;
}

export interface ManagedBlueprintList {
  publishNeedsApproval: boolean;
  items: ManagedBlueprintItem[];
}

export interface BlueprintSharing {
  allTenants: boolean;
  tenantIds: string[];
}

export interface VersionSummary {
  number: number;
  notes?: string | null;
  publishedAt: string;
  publishedBy?: string | null;
  retired: boolean;
}

/** A published blueprint with its draft, for those who manage it. */
export interface ManagedBlueprint extends BlueprintContent {
  id: string;
  owner: BlueprintOwner;
  name: string;
  description?: string | null;
  /** Of the definition of the draft. */
  inputs: BlueprintInput[];
  /** Every save of the draft raises it. */
  revision: number;
  updatedAt: string;
  updatedBy?: string | null;
  stacks: number;
  /** Null for a blueprint of a tenant. */
  sharing?: BlueprintSharing | null;
  publishNeedsApproval: boolean;
  /** The request to publish it that waits. */
  waitingRequestId?: string | null;
  /** The newest first. */
  versions: VersionSummary[];
}

export interface BlueprintDraft {
  name: string;
  description: string | null;
  definition: string;
  form?: BlueprintForm;
  allowedActions?: VmAction[];
  /** The draft that was changed. Not for a new blueprint. */
  revision?: number;
}

/** What a tenant can deploy. It never has the definition. */
export interface OfferedBlueprint {
  id: string;
  owner: BlueprintOwner;
  name: string;
  description?: string | null;
  version: number;
  notes?: string | null;
  publishedAt: string;
  inputs: BlueprintInput[];
  form: BlueprintForm;
  allowedActions: VmAction[];
}

/** The published blueprint that a stack was deployed from. */
export interface StackBlueprint {
  blueprintId: string;
  owner: BlueprintOwner;
  name: string;
  version: number;
  /** The version that new stacks get. */
  latestVersion?: number | null;
}
