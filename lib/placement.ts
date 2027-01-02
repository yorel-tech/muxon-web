import { ApiError, apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { fetchAllContentItems, fetchPlatformContentLibraries } from "@/lib/api/content-library";
import { formatMb } from "@/lib/vm";
import type { Vm } from "@/types/vm";

/** The capability to keep VMs on different servers, or on one. */
export const PLACEMENT_GROUPS = "compute.placement_groups";

/** The capability to give VMs devices of the servers: USB, and also PCI with {@link PLACEMENT}. */
export const DEVICE_TYPES = "compute.device_types";

/** The capability of an edition with policies, CPU types and PCI devices. */
export const PLACEMENT = "compute.placement";

export interface Named {
  id: string;
  /** Null when it was deleted since. */
  name?: string | null;
}

export type Strength = "REQUIRED" | "PREFERRED";
export type GroupRule = "APART" | "TOGETHER";
export type GroupState = "MET" | "NOT_MET" | "UNKNOWN";

// What a system administrator sees

export interface HostGroupInput {
  name: string;
  description?: string | null;
  nodeIds: string[];
}

export interface HostGroup {
  id: string;
  name: string;
  description?: string | null;
  nodes: Named[];
  policies: Named[];
}

export interface PlacementPolicyInput {
  name: string;
  description?: string | null;
  hostGroupId: string;
  effect: "RUN_ON" | "KEEP_OFF";
  strength: Strength;
  exclusive: boolean;
  osTypes: string[];
  tenantIds: string[];
  templateIds: string[];
  deviceTypeIds: string[];
}

export interface PlacementPolicy extends Pick<
  PlacementPolicyInput,
  "name" | "description" | "effect" | "strength" | "exclusive" | "osTypes"
> {
  id: string;
  hostGroup: Named;
  tenants: Named[];
  templates: Named[];
  deviceTypes: Named[];
  vms: number;
  broken: number;
}

/** How many VMs a policy would apply to, and how many of all VMs would break it. */
export interface PolicyPreview {
  vms: number;
  broken: number;
}

export interface CpuTypeInput {
  name: string;
  description?: string | null;
  model: string;
  flags: string[];
  vendor?: "INTEL" | "AMD" | null;
  isDefault: boolean;
}

export interface CpuType extends CpuTypeInput {
  id: string;
  /** Those that fit. */
  nodes: Named[];
  vms: number;
}

export type DeviceKind = "PCI" | "USB";

export interface DeviceTypeInput {
  name: string;
  description?: string | null;
  kind: DeviceKind;
  /** Only a USB type on Proxmox can have several. */
  sources: string[];
  /** For a share of a card: what the hypervisor calls it. */
  profile?: string | null;
  /** How many VMs share one card. */
  sharesPerDevice?: number | null;
  sharesPerVm?: number | null;
}

/** A way to split a card between VMs. */
export interface DeviceProfile {
  id: string;
  name?: string | null;
  memoryMb?: number | null;
  sharesPerDevice?: number | null;
  sharesPerVm?: number | null;
}

/** A USB device that is not plugged in. */
export interface MissingDevice {
  node: Named;
  source: string;
  /** The VM that has it and cannot start. */
  vm?: Named | null;
}

export interface DeviceType extends DeviceTypeInput {
  id: string;
  nodes: { id: string; name: string; total: number; used: number }[];
  vms: number;
  missing: MissingDevice[];
  /** Whether a server has named the profile. Null for whole devices. */
  profileChecked?: boolean | null;
  /** Why servers that have the devices cannot give them to a VM. */
  problem?: string | null;
}

/** What the nodes of a datacenter have. */
export interface DatacenterHardware {
  nodes: { id: string; name: string; cpuVendor?: string | null; cpuFlags?: string[] | null }[];
  cpuModels: string[];
  devices: {
    source: string;
    kind: DeviceKind;
    description?: string | null;
    count: number;
    /** Whether the cards are for sharing, so that a type for them needs a profile. */
    shared?: boolean;
    /** Those that the cards can take now. A full card has none. */
    profiles?: DeviceProfile[];
  }[];
}

// What a tenant sees

export interface PlacementGroupInput {
  name: string;
  rule: GroupRule;
  strength: Strength;
}

export interface PlacementGroup extends PlacementGroupInput {
  id: string;
  state: GroupState;
  stack?: Named | null;
  vms: Named[];
}

/** What a tenant can ask for in a datacenter. */
export interface TenantHardware {
  cpuTypes: {
    name: string;
    description?: string | null;
    isDefault: boolean;
    available: boolean;
  }[];
  deviceTypes: {
    name: string;
    description?: string | null;
    kind: DeviceKind;
    /** Whether a VM gets a share of a card. */
    shared?: boolean;
    limit: number;
    used: number;
    available: boolean;
  }[];
}

const system = (datacenterId: string) => `/api/v1/datacenters/${datacenterId}`;
const tenant = (tenantId: string, datacenterId: string) =>
  `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}`;

/** The calls for one kind of object of a datacenter. */
const objects = <T, Input>(kind: string) => ({
  list: (datacenterId: string) => apiGet<T[]>(`${system(datacenterId)}/${kind}`),
  save: (datacenterId: string, id: string | null, body: Input) =>
    id
      ? apiPut<T>(`${system(datacenterId)}/${kind}/${id}`, body)
      : apiPost<T>(`${system(datacenterId)}/${kind}`, body),
  remove: (datacenterId: string, id: string) =>
    apiDelete<void>(`${system(datacenterId)}/${kind}/${id}`),
});

export const hostGroups = objects<HostGroup, HostGroupInput>("host-groups");
export const placementPolicies = objects<PlacementPolicy, PlacementPolicyInput>(
  "placement-policies"
);
export const cpuTypes = objects<CpuType, CpuTypeInput>("cpu-types");
export const deviceTypes = objects<DeviceType, DeviceTypeInput>("device-types");

export const previewPolicy = (
  datacenterId: string,
  replaces: string | null,
  body: PlacementPolicyInput
) =>
  apiPost<PolicyPreview>(
    `${system(datacenterId)}/placement-policies/preview${replaces ? `?replaces=${replaces}` : ""}`,
    body
  );
export const fetchHardware = (datacenterId: string) =>
  apiGet<DatacenterHardware>(`${system(datacenterId)}/hardware`);

/** The tenants and templates that a policy can name. */
export async function fetchPolicyChoices(): Promise<{ tenants: Named[]; templates: Named[] }> {
  const [tenants, libraries] = await Promise.all([
    apiGet<{ items?: Named[] }>("/api/v1/tenants?perPage=200"),
    fetchPlatformContentLibraries(1, 200),
  ]);
  const items = await Promise.all(
    (libraries.items ?? []).map(({ id }) => fetchAllContentItems("platform", id))
  );
  return {
    tenants: (tenants.items ?? []).map(({ id, name }) => ({ id, name })),
    templates: items
      .flat()
      .filter(({ contentType }) => (contentType ?? "").toLowerCase() === "vm_template")
      .map(({ id, name }) => ({ id, name })),
  };
}

export const fetchPlacementGroups = (tenantId: string, datacenterId: string) =>
  apiGet<PlacementGroup[]>(`${tenant(tenantId, datacenterId)}/placement-groups`);
export const savePlacementGroup = (
  tenantId: string,
  datacenterId: string,
  id: string | null,
  body: PlacementGroupInput
) =>
  id
    ? apiPut<PlacementGroup>(`${tenant(tenantId, datacenterId)}/placement-groups/${id}`, body)
    : apiPost<PlacementGroup>(`${tenant(tenantId, datacenterId)}/placement-groups`, body);
export const deletePlacementGroup = (tenantId: string, datacenterId: string, id: string) =>
  apiDelete<void>(`${tenant(tenantId, datacenterId)}/placement-groups/${id}`);
export const fetchTenantHardware = (tenantId: string, datacenterId: string) =>
  apiGet<TenantHardware>(`${tenant(tenantId, datacenterId)}/hardware-types`);

/** Puts a VM into another group, or into none. */
export async function setVmGroup(
  tenantId: string,
  datacenterId: string,
  vm: Pick<Vm, "id" | "placement_group">,
  groupId: string | null
): Promise<void> {
  const path = (id: string) =>
    `${tenant(tenantId, datacenterId)}/placement-groups/${id}/vms/${vm.id}`;
  if (groupId) await apiPut(path(groupId), undefined);
  else if (vm.placement_group) await apiDelete(path(vm.placement_group.id));
}

// Words

export const GROUP_STATE: Record<
  GroupState,
  { label: string; variant: "success" | "warning" | "secondary" }
> = {
  MET: { label: "Rule met", variant: "success" },
  NOT_MET: { label: "Rule not met", variant: "warning" },
  UNKNOWN: { label: "Not known yet", variant: "secondary" },
};

export const describeGroupRule = (rule: GroupRule, strength: Strength) =>
  `${rule === "APART" ? "On different servers" : "On one server"}, ${
    strength === "REQUIRED" ? "always" : "when possible"
  }`;

export const OS_TYPES = [
  { value: "windows", label: "Windows" },
  { value: "linux", label: "Linux" },
  { value: "bsd", label: "BSD" },
];

/** "a, b or c" */
const either = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

const names = (items: Named[]) => either(items.map(({ name }) => name ?? "(deleted)"));

/** Which VMs a policy is for, such as "Windows VMs of Acme". */
export function describeConditions({
  osTypes,
  tenants,
  templates,
  deviceTypes: devices,
}: Pick<PlacementPolicy, "osTypes" | "tenants" | "templates" | "deviceTypes">): string {
  const systems = OS_TYPES.filter(({ value }) => osTypes.includes(value)).map((os) => os.label);
  return [
    systems.length > 0 ? `${either(systems)} VMs` : "VMs",
    devices.length > 0 && `with ${names(devices)}`,
    tenants.length > 0 && `of ${names(tenants)}`,
    templates.length > 0 && `from ${names(templates)}`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function describeEffect(
  policy: Pick<PlacementPolicy, "effect" | "strength" | "exclusive" | "hostGroup">
): string {
  const { effect, strength, exclusive, hostGroup } = policy;
  const verb =
    effect === "RUN_ON"
      ? strength === "REQUIRED"
        ? "Must run on"
        : "Run if possible on"
      : strength === "REQUIRED"
        ? "Must stay off"
        : "Stay off if possible:";
  return `${verb} ${hostGroup.name}${exclusive ? ", which no other VMs may use" : ""}`;
}

const vmCount = (count: number) => (count === 1 ? "1 VM" : `${count} VMs`);

/** What to know before saving a policy. */
export function describePreview({ vms, broken }: PolicyPreview): string {
  const applies = `This applies to ${vmCount(vms)}.`;
  if (broken === 0) return `${applies} None breaks it.`;
  return `${applies} ${vmCount(broken)} ${broken === 1 ? "breaks" : "break"} it and will not be moved.`;
}

/** What is wrong with a policy, or null. The API checks the rest. */
export function policyProblem(form: PlacementPolicyInput): string | null {
  if (!form.name.trim()) return "Enter a name.";
  if (!form.hostGroupId) return "Select a host group.";
  const conditions = [form.osTypes, form.tenantIds, form.templateIds, form.deviceTypeIds];
  return conditions.every((values) => values.length === 0)
    ? "Say which VMs the policy is for."
    : null;
}

/** The device types that a tenant may use, with how many are left in its limit. */
export const usableDevices = (hardware: TenantHardware | null) =>
  (hardware?.deviceTypes ?? [])
    .filter(({ limit }) => limit > 0)
    .map((type) => ({ ...type, left: Math.max(0, type.limit - type.used) }));

export const describeDevices = (devices: { type: string; count?: number }[] | null | undefined) =>
  devices?.map(({ type, count = 1 }) => (count > 1 ? `${count} × ${type}` : type)).join(", ") ||
  undefined;

/** Such as "NVIDIA RTXA5000-8Q, 8 GB (nvidia-660)". */
export function describeProfile({ id, name, memoryMb }: DeviceProfile): string {
  const facts = [name, memoryMb ? formatMb(memoryMb) : null].filter(Boolean).join(", ");
  return facts ? `${facts} (${id})` : id;
}

/** Such as "nvidia-660, 3 VMs per card", or null for a type of whole devices. */
export const describeShares = ({
  profile,
  sharesPerDevice,
}: Pick<DeviceTypeInput, "profile" | "sharesPerDevice">) =>
  profile
    ? `${profile}, ${sharesPerDevice === 1 ? "1 VM" : `${sharesPerDevice} VMs`} per card`
    : null;

/** The fields of a shared type as they are typed. */
export interface ShareFields {
  profile: string;
  perDevice: string;
  perVm: string;
}

/** What to save for the shares, or what is wrong with them. */
export function readShares({
  profile,
  perDevice,
  perVm,
}: ShareFields): Pick<DeviceTypeInput, "profile" | "sharesPerDevice" | "sharesPerVm"> | string {
  if (!profile.trim()) return "Say which profile a VM gets.";
  const isCount = (text: string) => /^[1-9]\d*$/.test(text.trim());
  if (!isCount(perDevice)) return "Say how many VMs share one card.";
  if (perVm.trim() && !isCount(perVm)) return "Enter how many shares a VM can have, or nothing.";
  return {
    profile: profile.trim(),
    sharesPerDevice: Number(perDevice),
    sharesPerVm: perVm.trim() ? Number(perVm) : null,
  };
}

/** Whether the VM has to stop before a device of this kind is added or removed. */
export const needsStop = (kind: DeviceKind, vm: Pick<Vm, "status">) =>
  kind === "PCI" && vm.status !== "STOPPED";

/** Such as "pve-1: dongle-2 is not plugged in, so the VM web-1 cannot start". */
export const describeMissing = ({ node, source, vm }: MissingDevice) =>
  `${node.name}: ${source} is not plugged in${vm ? `, so the VM ${vm.name ?? "(deleted)"} cannot start` : ""}`;

/** Where the create-VM form shows a refused placement. */
export type PlacementField = "group" | "cpuType" | "devices" | "memory" | "storage" | "guarantee";

const FIELD_OF: Record<string, PlacementField> = {
  placementGroup: "group",
  deviceType: "devices",
  cpuType: "cpuType",
  storage: "storage",
  memory: "memory",
  cpu: "memory",
};

/**
 * The field that caused a refused placement, with what the API says. The field is null when it was a
 * policy, and the whole answer is null when the error is about something else.
 */
export function placementRefusal(
  error: unknown
): { field: PlacementField | null; message: string } | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === "GUARANTEE_EXCEEDED") {
    return { field: "guarantee", message: error.detail ?? error.message };
  }
  if (error.code !== "PLACEMENT_IMPOSSIBLE") return null;
  const key = Object.keys(FIELD_OF).find((name) => name in (error.details ?? {}));
  return { field: key ? FIELD_OF[key] : null, message: error.detail ?? error.message };
}

/** The device limits to save. A type without a number gives none. */
export function deviceLimits(fields: Record<string, string>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(fields)
      .map(([type, text]) => [type, Number(text)] as const)
      .filter(([, count]) => Number.isInteger(count) && count > 0)
  );
}
