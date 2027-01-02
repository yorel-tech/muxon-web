import { parse } from "yaml";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api";

export type PluginStatus = "REGISTERED" | "ACTIVE" | "DEGRADED" | "DISABLED" | string;
export type WhenUnavailable = "ALLOW" | "REFUSE";

export interface PluginCapability {
  type: string;
  name?: string | null;
  optional: boolean;
  accepted: boolean;
  /** False when this edition does not have it. */
  supported: boolean;
  /** Kinds of request, for `request-check`. */
  kinds: string[];
}

export interface PluginPermission {
  action: string;
  scope: "TENANT" | "SYSTEM";
  description: string;
  /** Built-in roles that get it, next to the administrators. */
  roles: string[];
}

export interface Plugin {
  id: string;
  name: string;
  version: string;
  displayName?: string | null;
  source: "BUILTIN" | string;
  status: PluginStatus;
  lastError?: string | null;
  whenUnavailable: WhenUnavailable;
  grpcAddress?: string | null;
  certificateEndsAt?: string | null;
  lastHealthCheck?: { checkedAt: string; healthy: boolean; error?: string | null } | null;
  capabilities: PluginCapability[];
  permissions: PluginPermission[];
  routes: { method: string; path: string; scope: string; permission: string }[];
  modules: { id: string; displayName: string; place?: string | null; group?: string | null }[];
}

/** What a plugin proves with who it is. Core shows it once. */
export interface PluginCertificate {
  certificate: string;
  privateKey: string;
  caCertificate: string;
}

export interface PluginSettings {
  acceptedCapabilities: string[];
  whenUnavailable?: WhenUnavailable;
}

const BASE = "/api/v1/admin/plugins";

export const fetchPlugins = () => apiGet<Plugin[]>(BASE);

export const registerPlugin = (manifest: object) =>
  apiPost<{ plugin: Plugin; certificate: PluginCertificate | null }>(BASE, { manifest });

export const activatePlugin = (id: string, settings: PluginSettings) =>
  apiPost<Plugin>(`${BASE}/${id}/activate`, settings);

export const changePlugin = (id: string, settings: PluginSettings) =>
  apiPatch<Plugin>(`${BASE}/${id}`, settings);

export const disablePlugin = (id: string) => apiPost<Plugin>(`${BASE}/${id}/disable`);

export const deletePlugin = (id: string) => apiDelete<void>(`${BASE}/${id}`);

export const resetCertificates = (id: string) =>
  apiPost<PluginCertificate>(`${BASE}/${id}/reset-certificates`);

export const checkPlugin = (id: string) =>
  apiPost<{ healthy: boolean; statusMessage: string }>(`${BASE}/${id}/health-check`);

/** Reads a manifest in YAML or JSON. Core checks what it says. */
export function parseManifest(text: string): object {
  let value: unknown;
  try {
    value = parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0].replace(/:$/, "") : "";
    throw new Error(`This is not valid YAML or JSON. ${reason}`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("This is not the manifest of a plugin.");
  }
  return value;
}

export const pluginTitle = (plugin: Plugin) => plugin.displayName || plugin.name;

export const isWorking = ({ status }: Plugin) => status === "ACTIVE" || status === "DEGRADED";

const STATES: Record<
  string,
  { label: string; variant: "success" | "warning" | "secondary" | "info" }
> = {
  REGISTERED: { label: "Not active yet", variant: "info" },
  ACTIVE: { label: "Active", variant: "success" },
  DEGRADED: { label: "Not answering", variant: "warning" },
  DISABLED: { label: "Disabled", variant: "secondary" },
};

export const pluginState = (status: PluginStatus) =>
  STATES[status] ?? { label: status, variant: "secondary" as const };

const REQUEST_KINDS: Record<string, string> = {
  VM_CREATE: "new VMs",
  VM_RESIZE: "larger VMs",
  VM_START: "starts of VMs",
  VM_DISK_ADD: "new disks",
  VM_DEVICE_ADD: "new devices of VMs",
  BLUEPRINT_DEPLOY: "new stacks",
  FLOATING_IP_ALLOCATE: "new floating IPs",
};

/** "a, b and c" */
export function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** What a capability lets the plugin do, in words for an administrator. */
export function describeCapability(
  { type, kinds, name }: PluginCapability,
  plugin: Plugin
): { title: string; text: string } {
  switch (type) {
    case "directory-reader":
      return {
        title: "Read names",
        text: "It can read the names of all tenants, datacenters, compute profiles, storage classes and device types.",
      };
    case "email-sender":
      return {
        title: "Send emails",
        text: "It can send emails through Muxon to users who hold one of its permissions. It does not see their addresses.",
      };
    case "usage-reader":
      return {
        title: "Read usage",
        text: "It can read what every tenant uses and used: VMs, storage, devices and addresses.",
      };
    case "request-check":
      return {
        title: "Decide about requests",
        text: `Muxon asks it about ${listed(kinds.map((kind) => REQUEST_KINDS[kind] ?? kind))} first. It can refuse them, or ask for an approval. They then depend on this plugin.`,
      };
    case "api":
      return {
        title: "Add its own API",
        text: `Muxon passes requests for ${plugin.routes.length === 1 ? "one address" : `${plugin.routes.length} addresses`} to it, after it has checked the user and the permission.`,
      };
    case "ui-extension":
      return {
        title: "Add pages to the console",
        text: `${plugin.modules.length > 0 ? `${listed(plugin.modules.map((module) => module.displayName))}. ` : ""}Its pages run with the rights of the user who opens them, so they can do what this user can do. Activate only plugins that you trust.`,
      };
    case "runtime":
      return {
        title: `Run workloads${name ? ` of the type ${name}` : ""}`,
        text: "Muxon sends it the tasks for these workloads.",
      };
    case "service":
      return {
        title: `Offer the service${name ? ` ${name}` : ""}`,
        text: "Tenants can order it, and the plugin creates and removes it.",
      };
    case "resource-provider":
      return {
        title: `Manage resources${name ? ` of the type ${name}` : ""}`,
        text: "Muxon sends it the tasks to create, change and remove them.",
      };
    default:
      return { title: type, text: "This version of the console does not know what it does." };
  }
}

/** One entry for each type, because an administrator accepts a type as a whole. */
export function capabilityTypes(plugin: Plugin): PluginCapability[] {
  const types = new Map<string, PluginCapability>();
  for (const capability of plugin.capabilities) {
    const known = types.get(capability.type);
    types.set(
      capability.type,
      known
        ? {
            ...known,
            name: known.name && capability.name ? `${known.name}, ${capability.name}` : known.name,
            optional: known.optional && capability.optional,
            kinds: [...known.kinds, ...capability.kinds],
          }
        : capability
    );
  }
  return [...types.values()];
}
