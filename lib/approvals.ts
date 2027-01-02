import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { formatMoney, type RequestNote } from "@/lib/showback";
import { formatMb } from "@/lib/vm";
import type { BlueprintContent, BlueprintOwner } from "@/types/published-blueprint";

/** The capability of an edition that can hold requests until someone approves them. */
export const APPROVALS = "governance.approvals";

/** Fired after a decision, so that the count in the navigation follows at once. */
export const APPROVALS_CHANGED = "muxon:approvals-changed";

export type Approver = "TENANT" | "PLATFORM";
export type ApprovalStatus = "WAITING" | "APPROVED" | "REJECTED" | "CANCELLED" | "EXPIRED";

/** What the API answers instead of a job when a request waits for approval. */
export interface HeldRequest {
  id: string;
  status: ApprovalStatus;
  approver: Approver;
  reasons: string[];
  expiresAt: string;
}

/** Whether the rules would hold a request, as part of its cost estimate. */
export interface ApprovalForecast {
  needed: boolean;
  approver?: Approver | null;
  reasons: string[];
}

export interface VmSize {
  cpus: number;
  memoryMb: number;
  storageMb: number;
}

export type ApprovalKind =
  | "VM_CREATE"
  | "BLUEPRINT_DEPLOY"
  | "PUBLISHED_BLUEPRINT_DEPLOY"
  | "BLUEPRINT_PUBLISH"
  | "VM_RESTORE"
  | "VM_RESIZE"
  | "VM_DISK_ADD"
  | "VM_DEVICE_ADD"
  | "VM_LEASE_RENEW"
  | "STACK_LEASE_RENEW";

export interface ApprovalRequest {
  id: string;
  /** Null for a version of a blueprint of the platform, like the name. */
  tenantId?: string | null;
  tenantName?: string | null;
  datacenterName?: string | null;
  kind: ApprovalKind;
  status: ApprovalStatus;
  approver: Approver;
  requester: string;
  /** Whether the user sent it. */
  own: boolean;
  /** Whether the user can approve or reject it. */
  canDecide: boolean;
  targetId?: string | null;
  targetName: string;
  vms: { name: string; before?: VmSize | null; after: VmSize; template?: string | null }[];
  /** Of a renewal. */
  lease?: { from: string; to: string; renewals: number } | null;
  /** What plugins said when the request was sent. */
  notes?: RequestNote[] | null;
  /** The published blueprint that is deployed. */
  blueprint?: { id: string; name: string; version: number } | null;
  /** The version to publish. A list leaves out the contents. */
  publication?: {
    owner: BlueprintOwner;
    notes?: string | null;
    draft?: BlueprintContent | null;
    /** What is offered now. Null when nothing is. */
    newest?: (BlueprintContent & { version?: number | null }) | null;
  } | null;
  monthlyCost?: number | null;
  currency?: string | null;
  reasons: string[];
  note?: string | null;
  createdAt: string;
  expiresAt: string;
  decidedAt?: string | null;
  decidedBy?: string | null;
  decisionReason?: string | null;
  result?: {
    vmIds: string[];
    stackId?: string | null;
    jobIds: string[];
    /** The version that was published. */
    blueprintVersion?: number | null;
    error?: string | null;
  } | null;
}

export interface ApprovalRuleInput {
  tenantId: string;
  name: string;
  approver: Approver;
  maxCpus: number | null;
  maxMemoryMb: number | null;
  maxStorageGb: number | null;
  templateIds: string[];
  blueprintIds: string[];
  maxMonthlyCost: number | null;
}

/** A published blueprint that a rule can name. */
export interface NamedBlueprint {
  id: string;
  name: string;
  owner: BlueprintOwner;
}

export interface ApprovalRule extends Omit<ApprovalRuleInput, "templateIds" | "blueprintIds"> {
  id: string;
  /** The name is missing when the template was deleted. */
  templates: { id: string; name?: string | null }[];
  blueprints?: NamedBlueprint[];
  currency?: string | null;
}

/** API path of the requests of one tenant, or of all tenants for the platform. */
export function requestsPath(tenantId: string | null): string {
  return tenantId ? `/api/v1/tenants/${tenantId}/approval-requests` : "/api/v1/approval-requests";
}

/** How many requests a list shows. The API gives no more at once. */
export const LIST_SIZE = 200;

export function fetchRequests(
  path: string,
  filter: { status?: ApprovalStatus | ""; mine?: boolean }
): Promise<{ items: ApprovalRequest[]; total: number }> {
  const query = new URLSearchParams({ size: String(LIST_SIZE) });
  if (filter.status) query.set("status", filter.status);
  if (filter.mine) query.set("mine", "true");
  return apiGet(`${path}?${query}`);
}

/** How many requests wait for a decision of the user. */
export async function countAwaiting(path: string): Promise<number> {
  return (await apiGet<{ total: number }>(`${path}?awaitingMe=true&size=1`)).total;
}

export function fetchRequest(path: string, id: string): Promise<ApprovalRequest> {
  return apiGet(`${path}/${id}`);
}

async function decide(url: string, body?: object): Promise<ApprovalRequest> {
  try {
    return await apiPost<ApprovalRequest>(url, body);
  } finally {
    // Also after a refusal: someone else may have decided first.
    if (typeof window !== "undefined") window.dispatchEvent(new Event(APPROVALS_CHANGED));
  }
}

export const approveRequest = (path: string, id: string) => decide(`${path}/${id}/approve`);
export const rejectRequest = (path: string, id: string, reason: string) =>
  decide(`${path}/${id}/reject`, { reason });
export const cancelRequest = (path: string, id: string) => decide(`${path}/${id}/cancel`);

export function fetchApprovalRules(tenantId: string): Promise<ApprovalRule[]> {
  return apiGet(`/api/v1/approval-rules?tenantId=${tenantId}`);
}

/** The published blueprints of the platform and of the tenant. */
export function fetchRuleBlueprints(tenantId: string): Promise<NamedBlueprint[]> {
  return apiGet(`/api/v1/approval-rules/blueprints?tenantId=${tenantId}`);
}

/** Adds a rule, or replaces the one with the ID. */
export function saveApprovalRule(rule: ApprovalRuleInput, id?: string): Promise<ApprovalRule> {
  return id
    ? apiPut(`/api/v1/approval-rules/${id}`, rule)
    : apiPost("/api/v1/approval-rules", rule);
}

export function deleteApprovalRule(id: string): Promise<void> {
  return apiDelete(`/api/v1/approval-rules/${id}`);
}

export const APPROVERS: Record<Approver, string> = {
  TENANT: "Approvers of the tenant",
  PLATFORM: "Platform administrators",
};

/** One of them, within a sentence. */
export const ONE_APPROVER: Record<Approver, string> = {
  TENANT: "an approver of the tenant",
  PLATFORM: "a platform administrator",
};

export const APPROVER_OPTIONS = (["TENANT", "PLATFORM"] as const).map((value) => ({
  value,
  label: APPROVERS[value],
}));

export const STATUSES = {
  WAITING: { label: "Waiting", variant: "warning" },
  APPROVED: { label: "Approved", variant: "success" },
  REJECTED: { label: "Rejected", variant: "error" },
  CANCELLED: { label: "Cancelled", variant: "default" },
  EXPIRED: { label: "Expired", variant: "default" },
} as const;

/** Such as "New VM web-1". */
export function describeRequest({
  kind,
  targetName,
}: Pick<ApprovalRequest, "kind" | "targetName">): string {
  switch (kind) {
    case "VM_CREATE":
      return `New VM ${targetName}`;
    case "VM_RESTORE":
      return `New VM ${targetName} from a backup`;
    case "BLUEPRINT_DEPLOY":
    case "PUBLISHED_BLUEPRINT_DEPLOY":
      return `New stack ${targetName}`;
    case "VM_RESIZE":
      return `Resize of ${targetName}`;
    case "VM_DISK_ADD":
      return `New disk for ${targetName}`;
    case "VM_DEVICE_ADD":
      return `New device for ${targetName}`;
    case "VM_LEASE_RENEW":
      return `Later expiry date for VM ${targetName}`;
    case "STACK_LEASE_RENEW":
      return `Later expiry date for stack ${targetName}`;
    case "BLUEPRINT_PUBLISH":
      return `New version of blueprint ${targetName}`;
  }
}

export function describeSize({ cpus, memoryMb, storageMb }: VmSize): string {
  return [
    `${cpus} ${cpus === 1 ? "vCPU" : "vCPUs"}`,
    `${formatMb(memoryMb)} memory`,
    `${formatMb(storageMb)} storage`,
  ].join(", ");
}

/** What the request changes, in one line. */
export function describeChange(request: ApprovalRequest): string {
  if (request.lease) {
    return `${formatDetailDate(request.lease.from)} to ${formatDetailDate(request.lease.to)}`;
  }
  if (request.publication) return request.publication.notes || "—";
  if (request.kind === "VM_DEVICE_ADD") return "One more device";
  const [first, ...others] = request.vms;
  if (!first) return "—";
  if (others.length > 0) return `${request.vms.length} VMs`;
  return first.before ? describeGrowth(first.before, first.after) : describeSize(first.after);
}

/** Only the values that differ, such as "2 to 4 vCPUs, 4 GB to 8 GB memory". */
function describeGrowth(before: VmSize, after: VmSize): string {
  return [
    before.cpus !== after.cpus && `${before.cpus} to ${after.cpus} vCPUs`,
    before.memoryMb !== after.memoryMb &&
      `${formatMb(before.memoryMb)} to ${formatMb(after.memoryMb)} memory`,
    before.storageMb !== after.storageMb &&
      `${formatMb(before.storageMb)} to ${formatMb(after.storageMb)} storage`,
  ]
    .filter(Boolean)
    .join(", ");
}

function either(parts: string[]): string {
  return parts.length < 2
    ? parts.join()
    : `${parts.slice(0, -1).join(", ")} or ${parts[parts.length - 1]}`;
}

/** What a rule holds, such as "More than 8 vCPUs or more than 32 GB of memory per VM". */
export function describeRule(rule: ApprovalRule): string {
  const sizes = [
    rule.maxCpus != null && `more than ${rule.maxCpus} ${rule.maxCpus === 1 ? "vCPU" : "vCPUs"}`,
    rule.maxMemoryMb != null && `more than ${formatMb(rule.maxMemoryMb)} of memory`,
    rule.maxStorageGb != null && `more than ${formatMb(rule.maxStorageGb * 1024)} of storage`,
  ].filter((text) => text !== false);
  const conditions = [
    sizes.length > 0 && `VMs with ${either(sizes)}`,
    rule.templates.length > 0 &&
      `new VMs from ${either(rule.templates.map(({ name }) => name ?? "a deleted template"))}`,
    rule.blueprints?.length &&
      `stacks from the blueprint ${either(rule.blueprints.map(({ name }) => name))}`,
    rule.maxMonthlyCost != null &&
      `requests that cost more than ${formatMoney(rule.maxMonthlyCost, rule.currency)} per month`,
  ].filter(Boolean);
  const text = conditions.join("; ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What the user typed in the form of a rule. An empty text means that there is no such condition. */
export interface RuleForm {
  name: string;
  approver: Approver;
  cpus: string;
  memoryGb: string;
  storageGb: string;
  templateIds: string[];
  blueprintIds: string[];
  monthlyCost: string;
}

export function toRuleForm(rule: ApprovalRule | null): RuleForm {
  const text = (value?: number | null) => value?.toString() ?? "";
  return {
    name: rule?.name ?? "",
    approver: rule?.approver ?? "TENANT",
    cpus: text(rule?.maxCpus),
    memoryGb: text(rule?.maxMemoryMb == null ? null : rule.maxMemoryMb / 1024),
    storageGb: text(rule?.maxStorageGb),
    // The API refuses templates that no longer exist.
    templateIds: rule?.templates.filter(({ name }) => name != null).map(({ id }) => id) ?? [],
    blueprintIds: rule?.blueprints?.map(({ id }) => id) ?? [],
    monthlyCost: text(rule?.maxMonthlyCost),
  };
}

/** The rule to save, or what is wrong with the form. */
export function toRuleInput(tenantId: string, form: RuleForm): ApprovalRuleInput | string {
  const number = (text: string) => (text.trim() === "" ? null : Number(text));
  const cpus = number(form.cpus);
  const memoryGb = number(form.memoryGb);
  const storageGb = number(form.storageGb);
  const monthlyCost = number(form.monthlyCost);
  if (!form.name.trim()) return "Give the rule a name.";
  if ([cpus, memoryGb, storageGb, monthlyCost].some((value) => value !== null && !(value >= 0))) {
    return "Limits must be numbers of 0 or more.";
  }
  if ([cpus, storageGb].some((value) => value !== null && !Number.isInteger(value))) {
    return "vCPUs and storage must be whole numbers.";
  }
  if (
    [cpus, memoryGb, storageGb, monthlyCost].every((value) => value === null) &&
    form.templateIds.length + form.blueprintIds.length === 0
  ) {
    return "Fill in at least one condition.";
  }
  return {
    tenantId,
    name: form.name.trim(),
    approver: form.approver,
    maxCpus: cpus,
    maxMemoryMb: memoryGb === null ? null : Math.round(memoryGb * 1024),
    maxStorageGb: storageGb,
    templateIds: form.templateIds,
    blueprintIds: form.blueprintIds,
    maxMonthlyCost: monthlyCost,
  };
}
