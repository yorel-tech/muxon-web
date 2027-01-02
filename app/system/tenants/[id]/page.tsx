"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { ApprovalRulesCard } from "@/components/tenants/ApprovalRulesCard";
import { BackupRulesCard } from "@/components/tenants/BackupRulesCard";
import { LimitHint } from "@/components/tenants/LimitHint";
import { NetworkCard } from "@/components/tenants/NetworkCard";
import { LeaseRulesCard } from "@/components/tenants/LeaseRulesCard";
import { AddUsersModal } from "@/components/users/AddUsersModal";
import { TemporaryAccessModal } from "@/components/users/TemporaryAccessModal";
import { useAuth } from "@/lib/auth-context";
import { APPROVALS } from "@/lib/approvals";
import { useCapabilities } from "@/lib/capabilities-context";
import { BACKUPS } from "@/lib/backups";
import {
  describeLimit,
  describeShare,
  fetchCapacitySummary,
  GUARANTEES,
  saveGrantGuarantee,
  typedNumber,
  type CapacitySummary,
  type GrantGuarantee,
  type Resource,
} from "@/lib/capacity";
import { DEVICE_TYPES, deviceLimits, deviceTypes, type DeviceType } from "@/lib/placement";
import { LEASE_RULES } from "@/lib/lease";
import { useUiModules } from "@/lib/plugin-modules";
import { useProductInfo } from "@/lib/product-info-context";
import { Select } from "@/components/ui/atoms/select";
import { fetchRoles, type Role } from "@/lib/users";
import { PluginModule } from "@/components/plugins/PluginModule";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Badge } from "@/components/ui/atoms/badge";
import { Table, Column } from "@/components/ui/organisms/table";
import { Dropdown, DropdownOption } from "@/components/ui/molecules/dropdown";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  CalendarClock,
  DatabaseBackup,
  ClipboardCheck,
  Loader2,
  Network,
  Pencil,
  Trash2,
  Building2,
  X,
  BarChart3,
  Server,
  Users,
  Database,
  Shield,
  UserPlus,
  KeyRound,
  FileText,
  Plug,
  Plus,
  Settings,
  Sliders,
  ExternalLink,
} from "lucide-react";
import { apiGet, apiPut, apiPost, apiPatch, apiDelete, executeLinkAction } from "@/lib/api";
import { findLink, normalizeEntityLinks } from "@/lib/hateoas";
import { openTenantPortalInNewTab } from "@/lib/tenant-context";
import { DetailRow, formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Tabs } from "@/components/ui/molecules/tabs";
import type { Link as HateoasLink } from "@/types/provider";

interface TenantDetail {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  metadata?: Record<string, string>;
  _links?: HateoasLink[];
}

/** Matches API TenantDatacenterGrant: datacenter is read-only (name = datacenter name) */
interface TenantDatacenterGrant {
  id?: string;
  tenantId?: string;
  tenant?: { id: string; name?: string; description?: string };
  datacenterId: string;
  datacenter?: { id: string; name?: string; description?: string };
  access?: boolean;
  limits?: ResourceLimits;
  guarantee?: GrantGuarantee | null;
  overrideSettings?: DatacenterSettings;
  enabledFeatures?: string[];
  createdAt?: string;
  updatedAt?: string;
}

interface TenantDatacenterGrantList {
  items?: TenantDatacenterGrant[];
  total?: number;
  page?: number;
  perPage?: number;
}

interface IdpSettings {
  type?: string;
  issuerUrl?: string;
  metadataUrl?: string;
  autoProvisionUsers?: boolean;
  justInTimeProvisioning?: boolean;
  mfaEnforced?: boolean;
}

interface TenantSettings {
  idp?: IdpSettings;
  notifications?: unknown;
  lease?: unknown;
  audit?: { auditRetentionDays?: number; enableApiAudit?: boolean };
}

interface TenantUser {
  user_id: string;
  external_id?: string;
  username?: string;
  email?: string;
  display_name?: string;
  role_name?: string;
  group_name?: string | null;
  scope_type?: string;
  scope_id?: string | null;
  expires_at?: string | null;
}

interface UserListResponse {
  items?: TenantUser[];
  total?: number;
  page?: number;
  perPage?: number;
}

/** ResourceLimits per OpenAPI commons */
interface ResourceLimits {
  maxCpus?: number;
  maxMemoryGb?: number;
  maxStorageGb?: number;
  maxVms?: number;
  maxVolumes?: number;
  maxLoadBalancers?: number;
  storageClassLimitsGb?: Record<string, number>;
  /** How many devices of each type. A type that is left out gives none. */
  devices?: Record<string, number>;
}

/** Sum of a limit over all grants, or null when any grant leaves it unlimited. */
function totalGrantLimit(
  grants: TenantDatacenterGrant[] | undefined,
  key: Exclude<keyof ResourceLimits, "storageClassLimitsGb" | "devices">
): number | null {
  if (!grants?.length) return null;
  let total = 0;
  for (const grant of grants) {
    const limit = grant.limits?.[key];
    if (limit == null) return null;
    total += limit;
  }
  return total;
}

/** DatacenterSettings override on grant (optional fields) */
interface DatacenterSettings {
  vmClasses?: string[];
  storageClasses?: string[];
  networkDomains?: string[];
  providerSpecificSettings?: Record<string, unknown>;
}

interface DatacenterListItem {
  id: string;
  name: string;
  description?: string;
  capacity?: { totalCpus?: number; totalMemoryGb?: number; totalStorageGb?: number };
}

interface DatacenterSettingsResponse {
  vmClasses?: string[];
  storageClasses?: string[];
  networkDomains?: string[];
}

interface DatacenterDetailResponse {
  id: string;
  settings?: DatacenterSettingsResponse;
  nodeCluster?: { id?: string };
}

interface NodeClusterResponse {
  id: string;
  providerId?: string;
}

interface ProviderStorageResponseItem {
  mappedStorageClasses?: Array<{ storageClassName?: string }>;
}

function StorageClassMultiSelectDropdown({
  label,
  options,
  selected,
  onChange,
  disabled,
  pageSize = 5,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  pageSize?: number;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const uniq = (values: string[]): string[] => Array.from(new Set(values.filter(Boolean)));

  const q = query.trim().toLowerCase();
  const filtered = q ? options.filter((o) => o.toLowerCase().includes(q)) : options;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(currentPage * pageSize, currentPage * pageSize + pageSize);

  useEffect(() => {
    setPage(0);
  }, [query, options.length, pageSize]);

  const summary =
    selected.length === 0
      ? `Select ${label.toLowerCase()}`
      : selected.length === 1
        ? selected[0]
        : `${selected.length} selected`;

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-gray-700">{label}</label>
      <div className="relative">
        <button
          type="button"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-left text-sm bg-white hover:bg-gray-50 disabled:opacity-50 disabled:hover:bg-white"
          onClick={() => setOpen((v) => !v)}
          disabled={disabled}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={selected.length === 0 ? "text-gray-500" : "text-gray-900"}>
              {summary}
            </span>
            <span className="text-gray-400">{open ? "▲" : "▼"}</span>
          </div>
        </button>
        {open && (
          <div className="absolute z-50 mt-2 w-full bg-white border border-gray-200 rounded-lg shadow-lg p-3">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${label.toLowerCase()}…`}
              className="mb-2"
            />
            {filtered.length === 0 ? (
              <p className="text-sm text-gray-500 py-2">No matches.</p>
            ) : (
              <>
                <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded">
                  {pageItems.map((name) => {
                    const checked = selected.includes(name);
                    return (
                      <label
                        key={name}
                        className="flex items-center gap-2 px-2 py-2 text-sm text-gray-700"
                      >
                        <input
                          type="checkbox"
                          className="rounded border-gray-300"
                          checked={checked}
                          onChange={(e) => {
                            const isChecked = e.target.checked;
                            onChange(
                              isChecked
                                ? uniq([...selected, name])
                                : selected.filter((s) => s !== name)
                            );
                          }}
                        />
                        <span className="truncate">{name}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between mt-2 text-sm">
                  <span className="text-gray-500">
                    Page {currentPage + 1} / {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      disabled={currentPage === 0}
                    >
                      Prev
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      disabled={currentPage >= totalPages - 1}
                    >
                      Next
                    </Button>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onChange([])}
                    disabled={selected.length === 0}
                  >
                    Clear
                  </Button>
                  <Button type="button" size="sm" onClick={() => setOpen(false)}>
                    Done
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabFromUrl = searchParams.get("tab") ?? "overview";
  const [tenant, setTenant] = useState<TenantDetail | null>(null);
  const [grants, setGrants] = useState<TenantDatacenterGrantList | null>(null);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [userList, setUserList] = useState<UserListResponse | null>(null);
  const [vmCount, setVmCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [editModal, setEditModal] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [userRoleModal, setUserRoleModal] = useState<{ user: TenantUser; newRole: string } | null>(
    null
  );
  const [tenantRoles, setTenantRoles] = useState<Role[]>([]);
  const [rolesError, setRolesError] = useState<string | null>(null);
  const [addUserModal, setAddUserModal] = useState(false);
  const [temporaryAccessModal, setTemporaryAccessModal] = useState(false);
  const { user: currentUser } = useAuth();
  const { isEnterprise, hasCapability } = useProductInfo();
  const { can } = useCapabilities();
  const { data: modules } = useUiModules("system", null);
  const pluginTabs = (modules ?? []).filter((module) => module.place === "tenant-tab");
  const [addDatacenterModal, setAddDatacenterModal] = useState(false);

  // Add Datacenter wizard state
  const [addDcWizardStep, setAddDcWizardStep] = useState(0);
  const [availableDatacenters, setAvailableDatacenters] = useState<DatacenterListItem[]>([]);
  const [addDcLoadingDatacenters, setAddDcLoadingDatacenters] = useState(false);
  const [selectedDatacenterId, setSelectedDatacenterId] = useState<string | null>(null);
  const [grantAccess, setGrantAccess] = useState(true);
  const [limitMaxCpus, setLimitMaxCpus] = useState<string>("");
  const [limitMaxMemoryGb, setLimitMaxMemoryGb] = useState<string>("");
  const [limitMaxStorageGb, setLimitMaxStorageGb] = useState<string>("");
  const [limitMaxVms, setLimitMaxVms] = useState<string>("");
  const [limitMaxVolumes, setLimitMaxVolumes] = useState<string>("");
  const [limitMaxLoadBalancers, setLimitMaxLoadBalancers] = useState<string>("");
  const [addDcVmClassesStr, setAddDcVmClassesStr] = useState<string>("");
  const [addDcNetworkDomainsStr, setAddDcNetworkDomainsStr] = useState<string>("");
  const [addDcSelectedStorageClasses, setAddDcSelectedStorageClasses] = useState<string[]>([]);
  const [addDcStorageClassOptions, setAddDcStorageClassOptions] = useState<string[]>([]);
  const [addDcSettingsLoading, setAddDcSettingsLoading] = useState(false);
  const [addDcError, setAddDcError] = useState<string | null>(null);
  const [addDcSubmitting, setAddDcSubmitting] = useState(false);
  const [editGrantLimitsModal, setEditGrantLimitsModal] = useState<TenantDatacenterGrant | null>(
    null
  );
  const [editGrantSettingsModal, setEditGrantSettingsModal] =
    useState<TenantDatacenterGrant | null>(null);
  const [editLimitsForm, setEditLimitsForm] = useState<Record<string, string>>({});
  /** What the datacenter of the open limits form has. Null when it is not known. */
  const [dcCapacity, setDcCapacity] = useState<CapacitySummary | null>(null);
  const [editDeviceLimits, setEditDeviceLimits] = useState<Record<string, string>>({});
  const [editDeviceTypes, setEditDeviceTypes] = useState<DeviceType[]>([]);
  const [editSettingsForm, setEditSettingsForm] = useState<{
    vmClassesStr: string;
    networkDomainsStr: string;
    selectedStorageClasses: string[];
  }>({ vmClassesStr: "", networkDomainsStr: "", selectedStorageClasses: [] });
  const [editStorageClassOptions, setEditStorageClassOptions] = useState<string[]>([]);
  const [editSettingsLoading, setEditSettingsLoading] = useState(false);
  const [editGrantSubmitting, setEditGrantSubmitting] = useState(false);
  const [editGrantError, setEditGrantError] = useState<string | null>(null);

  const links = normalizeEntityLinks(tenant ?? {});
  const updateLink = findLink(links, "update");
  const deleteLink = findLink(links, "delete");

  const fetchTenant = async () => {
    const data = await apiGet(`/api/v1/tenants/${id}`);
    setTenant(data as TenantDetail);
  };

  const fetchGrants = async () => {
    try {
      const data = await apiGet(`/api/v1/tenants/${id}/datacenters?perPage=100`);
      setGrants(data as TenantDatacenterGrantList);
    } catch {
      setGrants(null);
    }
  };

  const fetchSettings = async () => {
    try {
      const data = await apiGet(`/api/v1/tenants/${id}/settings`);
      setSettings(data as TenantSettings);
    } catch {
      setSettings(null);
    }
  };

  const fetchUsers = async () => {
    try {
      const data = await apiGet(`/api/v1/tenants/${id}/users?perPage=100`);
      setUserList(data as UserListResponse);
    } catch {
      setUserList(null);
    }
  };

  const fetchVmCount = async () => {
    try {
      const data = await apiGet<{ vmCount?: number }>(`/api/v1/tenants/${id}/overview`);
      setVmCount(data?.vmCount ?? null);
    } catch {
      setVmCount(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await apiGet(`/api/v1/tenants/${id}`);
        if (!cancelled) setTenant(data as TenantDetail);
        await Promise.all([
          fetchGrants().then(() => {}),
          fetchSettings().then(() => {}),
          fetchUsers().then(() => {}),
          fetchVmCount(),
        ]);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load tenant");
          setTenant(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    async function loadDatacenterSettings() {
      if (!addDatacenterModal || !selectedDatacenterId) return;
      setAddDcSettingsLoading(true);
      try {
        const selectable = await fetchDatacenterSelectableSettings(selectedDatacenterId);
        if (cancelled) return;
        setAddDcStorageClassOptions(selectable.storageClasses ?? []);
      } catch (e) {
        if (!cancelled) {
          setAddDcStorageClassOptions([]);
          setAddDcError(e instanceof Error ? e.message : "Failed to load datacenter settings");
        }
      } finally {
        if (!cancelled) setAddDcSettingsLoading(false);
      }
    }
    loadDatacenterSettings();
    return () => {
      cancelled = true;
    };
  }, [addDatacenterModal, selectedDatacenterId]);

  const refetch = async () => {
    await fetchTenant();
    await fetchGrants();
    await fetchSettings();
    await fetchUsers();
  };

  const handleUpdate = async () => {
    if (!updateLink || !tenant) return;
    setActionLoading("update");
    try {
      await executeLinkAction(updateLink, {
        displayName: editDisplayName || undefined,
        description: editDescription || undefined,
      });
      setEditModal(false);
      await refetch();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Update failed");
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteLink || !tenant) return;
    if (!confirm(`Delete tenant "${tenant.displayName || tenant.name}"? This cannot be undone.`))
      return;
    setActionLoading("delete");
    try {
      await executeLinkAction(deleteLink);
      window.location.href = "/system/tenants";
    } catch (e) {
      alert(e instanceof Error ? e.message : "Delete failed");
      setActionLoading(null);
    }
  };

  const openAddDatacenterModal = () => {
    setAddDatacenterModal(true);
    setAddDcWizardStep(0);
    setSelectedDatacenterId(null);
    setGrantAccess(true);
    setLimitMaxCpus("");
    setLimitMaxMemoryGb("");
    setLimitMaxStorageGb("");
    setLimitMaxVms("");
    setLimitMaxVolumes("");
    setLimitMaxLoadBalancers("");
    setAddDcVmClassesStr("");
    setAddDcNetworkDomainsStr("");
    setAddDcSelectedStorageClasses([]);
    setAddDcStorageClassOptions([]);
    setAddDcSettingsLoading(false);
    setAddDcError(null);
    setAddDcSubmitting(false);
    setAvailableDatacenters([]);
    setAddDcLoadingDatacenters(true);
    (async () => {
      try {
        const data = await apiGet<{ items?: DatacenterListItem[] }>(
          "/api/v1/datacenters?perPage=200"
        );
        const items = data?.items ?? [];
        const grantedIds = new Set(
          (grants?.items ?? []).map((g) => getGrantDatacenterId(g)).filter(Boolean)
        );
        setAvailableDatacenters(items.filter((dc) => !grantedIds.has(dc.id)));
      } catch {
        setAvailableDatacenters([]);
      } finally {
        setAddDcLoadingDatacenters(false);
      }
    })();
  };

  const closeAddDatacenterModal = () => {
    setAddDatacenterModal(false);
    setAddDcWizardStep(0);
    setAddDcError(null);
    setAddDcSettingsLoading(false);
  };

  const parseOptionalInt = (s: string): number | undefined => {
    const v = s.trim();
    if (v === "") return undefined;
    const n = parseInt(v, 10);
    return Number.isNaN(n) || n < 0 ? undefined : n;
  };

  const parseCsv = (value: string): string[] =>
    value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const getGrantDatacenterId = (g: TenantDatacenterGrant): string =>
    g.datacenterId || g.datacenter?.id || "";

  const fetchTenantDatacenterGrant = async (datacenterId: string): Promise<TenantDatacenterGrant> =>
    apiGet<TenantDatacenterGrant>(`/api/v1/tenants/${id}/datacenters/${datacenterId}`);

  const buildGrantPatchPayload = (
    g: TenantDatacenterGrant,
    datacenterId: string,
    overrides: { limits?: ResourceLimits; overrideSettings?: DatacenterSettings } = {}
  ) => ({
    id: g.id,
    tenant: g.tenant ?? { id },
    datacenter: g.datacenter ?? { id: datacenterId },
    access: g.access ?? true,
    limits: overrides.limits ?? g.limits,
    enabledFeatures: g.enabledFeatures ?? [],
    overrideSettings: overrides.overrideSettings ?? g.overrideSettings,
  });

  const ensurePatchableGrant = async (
    g: TenantDatacenterGrant,
    datacenterId: string
  ): Promise<TenantDatacenterGrant> => {
    if (g.id && g.tenant?.id && (g.datacenter?.id || datacenterId)) {
      return g;
    }
    return fetchTenantDatacenterGrant(datacenterId);
  };

  const uniqueStrings = (values: string[]): string[] => Array.from(new Set(values.filter(Boolean)));

  const normalizeItems = <T,>(payload: unknown): T[] => {
    if (Array.isArray(payload)) return payload as T[];
    if (
      payload &&
      typeof payload === "object" &&
      Array.isArray((payload as { items?: unknown[] }).items)
    ) {
      return (payload as { items: T[] }).items;
    }
    return [];
  };

  const fetchDatacenterSelectableSettings = async (
    datacenterId: string
  ): Promise<DatacenterSettingsResponse> => {
    const datacenter = await apiGet<DatacenterDetailResponse>(
      `/api/v1/datacenters/${datacenterId}`
    );
    let vmClasses = datacenter.settings?.vmClasses ?? [];
    let storageClasses = datacenter.settings?.storageClasses ?? [];
    let networkDomains = datacenter.settings?.networkDomains ?? [];

    if (!vmClasses.length && !storageClasses.length && !networkDomains.length) {
      try {
        const settingsData = await apiGet<DatacenterSettingsResponse>(
          `/api/v1/datacenters/${datacenterId}/settings`
        );
        vmClasses = settingsData?.vmClasses ?? [];
        storageClasses = settingsData?.storageClasses ?? [];
        networkDomains = settingsData?.networkDomains ?? [];
      } catch {
        // Keep empty settings if endpoint is unavailable.
      }
    }

    let providerStorageClasses: string[] = [];
    const nodeClusterId = datacenter.nodeCluster?.id;
    if (nodeClusterId) {
      try {
        const cluster = await apiGet<NodeClusterResponse>(`/api/v1/node-clusters/${nodeClusterId}`);
        if (cluster.providerId) {
          const providerStorageData = await apiGet<
            ProviderStorageResponseItem[] | { items?: ProviderStorageResponseItem[] }
          >(`/api/v1/providers/${cluster.providerId}/storage?perPage=100`);
          const providerStorageItems =
            normalizeItems<ProviderStorageResponseItem>(providerStorageData);
          providerStorageClasses = uniqueStrings(
            providerStorageItems.flatMap((item) =>
              (item.mappedStorageClasses ?? [])
                .map((mapped) => mapped.storageClassName ?? "")
                .filter(Boolean)
            )
          );
        }
      } catch {
        // Fallback to datacenter-defined storage classes when provider lookup fails.
      }
    }

    return {
      vmClasses: uniqueStrings(vmClasses),
      // VM create accepts only classes on the datacenter's list, when it has one.
      storageClasses: uniqueStrings(
        storageClasses.length ? storageClasses : providerStorageClasses
      ),
      networkDomains: uniqueStrings(networkDomains),
    };
  };

  useEffect(() => {
    const datacenterId = editGrantLimitsModal
      ? getGrantDatacenterId(editGrantLimitsModal)
      : selectedDatacenterId;
    setDcCapacity(null);
    if (!datacenterId) return;
    let isLatest = true;
    // The limits can be set without it.
    fetchCapacitySummary(datacenterId).then(
      (summary) => isLatest && setDcCapacity(summary),
      () => undefined
    );
    return () => {
      isLatest = false;
    };
  }, [editGrantLimitsModal, selectedDatacenterId]);

  /** A limit for CPUs or for memory in GB, in the unit of the capacity summary. */
  const inSummaryUnit = (resource: Resource, limit: number | null | undefined) =>
    limit == null || Number.isNaN(limit) ? null : resource === "memory" ? limit * 1024 : limit;

  const limitHint = (resource: Resource, text: string, previous?: number) =>
    dcCapacity &&
    describeLimit(
      resource,
      dcCapacity[resource],
      inSummaryUnit(resource, previous),
      inSummaryUnit(resource, typedNumber(text))
    );

  const shareHint = (resource: Resource) => {
    const held = editGrantLimitsModal?.guarantee;
    const isMemory = resource === "memory";
    return describeShare(resource, {
      limit: inSummaryUnit(
        resource,
        typedNumber((isMemory ? editLimitsForm.maxMemoryGb : editLimitsForm.maxCpus) ?? "")
      ),
      percent: typedNumber(
        (isMemory ? editLimitsForm.memoryPercent : editLimitsForm.cpuPercent) ?? ""
      ),
      current: (isMemory ? held?.memoryMb : held?.cpus) ?? 0,
      guaranteeable: dcCapacity?.[resource].guaranteeable,
    });
  };

  const handleCreateTenantDatacenterGrant = async () => {
    if (!selectedDatacenterId) return;
    setAddDcSubmitting(true);
    setAddDcError(null);
    try {
      const limits: ResourceLimits = {};
      const maxCpus = parseOptionalInt(limitMaxCpus);
      const maxMemoryGb = parseOptionalInt(limitMaxMemoryGb);
      const maxStorageGb = parseOptionalInt(limitMaxStorageGb);
      const maxVms = parseOptionalInt(limitMaxVms);
      const maxVolumes = parseOptionalInt(limitMaxVolumes);
      const maxLoadBalancers = parseOptionalInt(limitMaxLoadBalancers);
      if (maxCpus != null) limits.maxCpus = maxCpus;
      if (maxMemoryGb != null) limits.maxMemoryGb = maxMemoryGb;
      if (maxStorageGb != null) limits.maxStorageGb = maxStorageGb;
      if (maxVms != null) limits.maxVms = maxVms;
      if (maxVolumes != null) limits.maxVolumes = maxVolumes;
      if (maxLoadBalancers != null) limits.maxLoadBalancers = maxLoadBalancers;
      const overrideSettings: DatacenterSettings = {
        vmClasses: parseCsv(addDcVmClassesStr),
        storageClasses: addDcSelectedStorageClasses,
        networkDomains: parseCsv(addDcNetworkDomainsStr),
      };
      const hasOverrideSettings =
        (overrideSettings.vmClasses?.length ?? 0) > 0 ||
        (overrideSettings.storageClasses?.length ?? 0) > 0 ||
        (overrideSettings.networkDomains?.length ?? 0) > 0;

      const body = {
        tenantId: id,
        datacenterId: selectedDatacenterId,
        access: grantAccess,
        ...(Object.keys(limits).length > 0 ? { limits } : {}),
        ...(hasOverrideSettings ? { overrideSettings } : {}),
      };
      await apiPost(`/api/v1/tenants/${id}/datacenters`, body);
      await fetchGrants();
      closeAddDatacenterModal();
    } catch (e) {
      setAddDcError(e instanceof Error ? e.message : "Failed to add datacenter");
    } finally {
      setAddDcSubmitting(false);
    }
  };

  const openEditGrantLimits = async (g: TenantDatacenterGrant) => {
    const datacenterId = getGrantDatacenterId(g);
    if (!datacenterId) {
      setEditGrantError("Datacenter ID is missing for this tenant grant");
      return;
    }
    setEditGrantSubmitting(true);
    let grant = g;
    try {
      grant = await fetchTenantDatacenterGrant(datacenterId);
    } catch {
      // Fallback to list row data when detail fetch fails.
    } finally {
      setEditGrantSubmitting(false);
    }
    let types: DeviceType[] = [];
    if (hasCapability(DEVICE_TYPES) && can("placement", "viewHardware")) {
      try {
        types = await deviceTypes.list(datacenterId);
      } catch {
        // The other limits can be changed without them.
      }
    }
    setEditDeviceTypes(types);
    setEditDeviceLimits(
      Object.fromEntries(
        Object.entries(grant.limits?.devices ?? {}).map(([type, count]) => [type, String(count)])
      )
    );
    setEditGrantLimitsModal(grant);
    setEditLimitsForm({
      maxCpus: grant.limits?.maxCpus?.toString() ?? "",
      maxMemoryGb: grant.limits?.maxMemoryGb?.toString() ?? "",
      maxStorageGb: grant.limits?.maxStorageGb?.toString() ?? "",
      maxVms: grant.limits?.maxVms?.toString() ?? "",
      maxVolumes: grant.limits?.maxVolumes?.toString() ?? "",
      maxLoadBalancers: grant.limits?.maxLoadBalancers?.toString() ?? "",
      cpuPercent: grant.guarantee?.cpuPercent?.toString() ?? "",
      memoryPercent: grant.guarantee?.memoryPercent?.toString() ?? "",
    });
    setEditGrantError(null);
  };

  const openEditGrantSettings = async (g: TenantDatacenterGrant) => {
    const datacenterId = getGrantDatacenterId(g);
    if (!datacenterId) {
      setEditGrantError("Datacenter ID is missing for this tenant grant");
      return;
    }
    setEditGrantError(null);
    setEditStorageClassOptions([]);
    setEditSettingsLoading(true);
    try {
      let grant = g;
      try {
        grant = await fetchTenantDatacenterGrant(datacenterId);
      } catch {
        // Fallback to list row data when detail fetch fails.
      }
      setEditGrantSettingsModal(grant);
      setEditSettingsForm({
        vmClassesStr: grant.overrideSettings?.vmClasses?.join(", ") ?? "",
        selectedStorageClasses: grant.overrideSettings?.storageClasses ?? [],
        networkDomainsStr: grant.overrideSettings?.networkDomains?.join(", ") ?? "",
      });
      const selectable = await fetchDatacenterSelectableSettings(datacenterId);
      setEditStorageClassOptions(
        uniqueStrings([
          ...(selectable.storageClasses ?? []),
          ...(grant.overrideSettings?.storageClasses ?? []),
        ])
      );
    } catch (e) {
      setEditGrantError(e instanceof Error ? e.message : "Failed to load provider storage classes");
    } finally {
      setEditSettingsLoading(false);
    }
  };

  const handleUpdateGrantLimits = async () => {
    const g = editGrantLimitsModal;
    if (!g || !id) return;
    const datacenterId = getGrantDatacenterId(g);
    if (!datacenterId) {
      setEditGrantError("Datacenter ID is missing for this tenant grant");
      return;
    }
    setEditGrantSubmitting(true);
    setEditGrantError(null);
    try {
      const patchableGrant = await ensurePatchableGrant(g, datacenterId);
      const { storageClassLimitsGb } = g.limits ?? {};
      const devices = deviceLimits(editDeviceLimits);
      const limits: ResourceLimits = {
        // Saving replaces all limits, so keep those that this form does not show.
        ...(storageClassLimitsGb ? { storageClassLimitsGb } : {}),
        ...(Object.keys(devices).length > 0 ? { devices } : {}),
      };
      const maxCpus = parseOptionalInt(editLimitsForm.maxCpus ?? "");
      const maxMemoryGb = parseOptionalInt(editLimitsForm.maxMemoryGb ?? "");
      const maxStorageGb = parseOptionalInt(editLimitsForm.maxStorageGb ?? "");
      const maxVms = parseOptionalInt(editLimitsForm.maxVms ?? "");
      const maxVolumes = parseOptionalInt(editLimitsForm.maxVolumes ?? "");
      const maxLoadBalancers = parseOptionalInt(editLimitsForm.maxLoadBalancers ?? "");
      if (maxCpus != null) limits.maxCpus = maxCpus;
      if (maxMemoryGb != null) limits.maxMemoryGb = maxMemoryGb;
      if (maxStorageGb != null) limits.maxStorageGb = maxStorageGb;
      if (maxVms != null) limits.maxVms = maxVms;
      if (maxVolumes != null) limits.maxVolumes = maxVolumes;
      if (maxLoadBalancers != null) limits.maxLoadBalancers = maxLoadBalancers;
      const before = {
        cpuPercent: g.guarantee?.cpuPercent ?? 0,
        memoryPercent: g.guarantee?.memoryPercent ?? 0,
      };
      const share = hasCapability(GUARANTEES)
        ? {
            cpuPercent: typedNumber(editLimitsForm.cpuPercent ?? "") ?? 0,
            memoryPercent: typedNumber(editLimitsForm.memoryPercent ?? "") ?? 0,
          }
        : before;
      const percents = [share.cpuPercent, share.memoryPercent];
      if (!percents.every((p) => Number.isInteger(p) && p >= 0 && p <= 100)) {
        throw new Error("A guaranteed percentage is a whole number from 0 to 100.");
      }
      const saveShare = async () => {
        await saveGrantGuarantee(id, datacenterId, share);
      };
      const isChanged =
        share.cpuPercent !== before.cpuPercent || share.memoryPercent !== before.memoryPercent;
      // A limit can only go once nothing of it is guaranteed, and has to be there before.
      const isSmaller =
        share.cpuPercent <= before.cpuPercent && share.memoryPercent <= before.memoryPercent;
      if (isChanged && isSmaller) await saveShare();
      await apiPatch(
        `/api/v1/tenants/${id}/datacenters/${datacenterId}`,
        buildGrantPatchPayload(patchableGrant, datacenterId, { limits })
      );
      if (isChanged && !isSmaller) await saveShare();
      setEditGrantLimitsModal(patchableGrant);
      setEditGrantLimitsModal(null);
      await fetchGrants();
    } catch (e) {
      setEditGrantError(e instanceof Error ? e.message : "Failed to update limits");
    } finally {
      setEditGrantSubmitting(false);
    }
  };

  const handleUpdateGrantSettings = async () => {
    const g = editGrantSettingsModal;
    if (!g || !id) return;
    const datacenterId = getGrantDatacenterId(g);
    if (!datacenterId) {
      setEditGrantError("Datacenter ID is missing for this tenant grant");
      return;
    }
    setEditGrantSubmitting(true);
    setEditGrantError(null);
    try {
      const patchableGrant = await ensurePatchableGrant(g, datacenterId);
      const overrideSettings: DatacenterSettings = {
        vmClasses: parseCsv(editSettingsForm.vmClassesStr),
        storageClasses: editSettingsForm.selectedStorageClasses,
        networkDomains: parseCsv(editSettingsForm.networkDomainsStr),
      };
      await apiPatch(
        `/api/v1/tenants/${id}/datacenters/${datacenterId}`,
        buildGrantPatchPayload(patchableGrant, datacenterId, { overrideSettings })
      );
      setEditGrantSettingsModal(null);
      await fetchGrants();
    } catch (e) {
      setEditGrantError(e instanceof Error ? e.message : "Failed to update settings");
    } finally {
      setEditGrantSubmitting(false);
    }
  };

  const handleUpdateUserRole = async () => {
    if (!userRoleModal || !id) return;
    setActionLoading(`role-${userRoleModal.user.user_id}`);
    try {
      await apiPut(`/api/v1/tenants/${id}/users/${userRoleModal.user.user_id}`, {
        role_name: userRoleModal.newRole,
        // Left out, the API would make a temporary role permanent.
        expires_at: userRoleModal.user.expires_at ?? null,
      });
      setUserRoleModal(null);
      await fetchUsers();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Update role failed");
    } finally {
      setActionLoading(null);
    }
  };

  const loadTenantRoles = async () => {
    setRolesError(null);
    try {
      setTenantRoles(await fetchRoles({ type: "tenant", tenantId: id }));
    } catch (e) {
      setRolesError(e instanceof Error ? e.message : "Unknown error");
    }
  };

  const openUserRole = (user: TenantUser) => {
    setUserRoleModal({ user, newRole: user.role_name || "" });
    loadTenantRoles();
  };

  const handleRemoveUser = async (userId: string) => {
    if (!confirm("Remove this user from the tenant?")) return;
    setActionLoading(`del-${userId}`);
    try {
      await apiDelete(`/api/v1/tenants/${id}/users/${userId}`);
      await fetchUsers();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Remove failed");
    } finally {
      setActionLoading(null);
    }
  };

  const openEdit = () => {
    setEditDisplayName(tenant?.displayName ?? "");
    setEditDescription(tenant?.description ?? "");
    setEditModal(true);
  };

  const getStatusVariant = (status: string | undefined) => {
    switch (status) {
      case "active":
        return "success";
      case "inactive":
        return "default";
      case "suspended":
        return "warning";
      default:
        return "default";
    }
  };

  const getGrantContextMenuOptions = (g: TenantDatacenterGrant): DropdownOption[] => [
    {
      label: "Edit limits",
      icon: <Sliders className="w-4 h-4" />,
      onClick: () => openEditGrantLimits(g),
    },
    {
      label: "Edit settings",
      icon: <Settings className="w-4 h-4" />,
      onClick: () => openEditGrantSettings(g),
    },
    {
      label: "View datacenter",
      icon: <ExternalLink className="w-4 h-4" />,
      onClick: () => {
        const datacenterId = getGrantDatacenterId(g);
        if (!datacenterId) {
          setEditGrantError("Datacenter ID is missing for this tenant grant");
          return;
        }
        router.push(`/system/datacenters/${datacenterId}?from=tenant&tenantId=${id}`);
      },
    },
  ];

  const grantColumns: Column<TenantDatacenterGrant>[] = [
    {
      key: "actions",
      header: "",
      cell: (row: TenantDatacenterGrant) => (
        <div className="flex justify-start" onClick={(e) => e.stopPropagation()}>
          <Dropdown
            trigger={<RowActionsTrigger title="Actions" />}
            options={getGrantContextMenuOptions(row)}
            position="right"
            usePortal={true}
          />
        </div>
      ),
      sortable: false,
    },
    {
      key: "name",
      header: "Name",
      cell: (row: TenantDatacenterGrant) => (
        <div className="font-medium text-gray-900">{row.datacenter?.name ?? row.datacenterId}</div>
      ),
      sortable: true,
    },
    {
      key: "description",
      header: "Description",
      cell: (row: TenantDatacenterGrant) => (
        <span className="text-gray-600 text-sm">{row.datacenter?.description ?? "—"}</span>
      ),
      sortable: false,
    },
    {
      key: "limits",
      header: "Limits",
      cell: (row: TenantDatacenterGrant) => {
        const l = row.limits;
        if (!l || (l.maxVms == null && l.maxCpus == null && l.maxMemoryGb == null))
          return <span className="text-gray-400">—</span>;
        const parts = [
          l.maxVms != null && `VMs: ${l.maxVms}`,
          l.maxCpus != null && `vCPUs: ${l.maxCpus}`,
          l.maxMemoryGb != null && `RAM: ${l.maxMemoryGb} GB`,
        ].filter(Boolean);
        return <span className="text-gray-600 text-sm">{parts.join(", ")}</span>;
      },
      sortable: false,
    },
  ];

  const ownRole = userList?.items?.find(
    (u) =>
      !!currentUser &&
      !u.group_name &&
      u.external_id === currentUser.id &&
      (!u.expires_at || new Date(u.expires_at) > new Date())
  );
  // In Core a system administrator already has full access to every tenant.
  const canGetTemporaryAccess = isEnterprise && !!currentUser && !!userList && !ownRole;

  const usersTotal = userList?.total ?? userList?.items?.length;
  const grantsTotal = grants?.total ?? grants?.items?.length;
  const vmsLimit = totalGrantLimit(grants?.items, "maxVms");
  const vmQuotaPct =
    vmCount !== null && vmsLimit ? Math.min(100, Math.round((vmCount / vmsLimit) * 100)) : null;
  // The API reports no vCPU, memory or storage usage per tenant, so only the limits are shown.
  const resourceLimits = [
    { label: "vCPUs", limit: totalGrantLimit(grants?.items, "maxCpus") },
    { label: "Memory (GB)", limit: totalGrantLimit(grants?.items, "maxMemoryGb") },
    { label: "Storage (GB)", limit: totalGrantLimit(grants?.items, "maxStorageGb") },
  ].filter((row) => row.limit !== null);

  if (loading) {
    return (
      <div className="min-h-screen bg-app flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (error || !tenant) {
    return (
      <div className="min-h-screen bg-app py-8">
        <Link
          href="/system/tenants"
          className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6"
        >
          <ArrowLeft size={20} />
          Back to Tenants
        </Link>
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-error-600">{error ?? "Tenant not found"}</p>
            <p className="text-sm text-gray-500 mt-2">
              The requested tenant may not exist or you may not have access.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <Link
            href="/system/tenants"
            className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
          >
            <ArrowLeft size={20} />
            <span className="font-medium">Back to Tenants</span>
          </Link>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mb-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-content">
                {tenant.displayName || tenant.name}
              </h1>
              {tenant.status && (
                <Badge variant={getStatusVariant(tenant.status)}>{tenant.status}</Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ownRole?.expires_at && (
                <span className="text-sm text-console-muted">
                  Your {ownRole.role_name} access ends {formatDetailDate(ownRole.expires_at)}
                </span>
              )}
              {canGetTemporaryAccess && (
                <Button
                  variant="secondary"
                  onClick={() => setTemporaryAccessModal(true)}
                  className="flex items-center gap-2"
                >
                  <KeyRound size={18} />
                  Get temporary access
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => openTenantPortalInNewTab(tenant)}
                className="flex items-center gap-2"
              >
                <ExternalLink size={18} />
                Go to Tenant Portal
              </Button>
            </div>
          </div>
          {tenant.description && <p className="text-gray-600 mt-1">{tenant.description}</p>}
        </motion.div>

        <Tabs
          variant="underline"
          defaultTab={tabFromUrl}
          tabs={[
            {
              id: "overview",
              label: "Overview",
              icon: <BarChart3 className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardContent className="pt-6">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-info-50">
                          <Users className="h-5 w-5 text-info-600" />
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">Users</p>
                          <p className="text-xl font-bold text-gray-900">{usersTotal ?? "—"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-info-50">
                          <Server className="h-5 w-5 text-info-600" />
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">Datacenters</p>
                          <p className="text-xl font-bold text-gray-900">{grantsTotal ?? "—"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success-50">
                          <Database className="h-5 w-5 text-success-600" />
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">VMs</p>
                          <p className="text-xl font-bold text-gray-900">{vmCount ?? "—"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning-50">
                          <BarChart3 className="h-5 w-5 text-warning-600" />
                        </div>
                        <div>
                          <p className="text-sm text-gray-500">VM quota used</p>
                          <p className="text-xl font-bold text-gray-900">
                            {vmQuotaPct !== null ? `${vmQuotaPct}%` : "—"}
                          </p>
                        </div>
                      </div>
                    </div>
                    {(vmQuotaPct !== null || resourceLimits.length > 0) && (
                      <div className="mt-4 space-y-3 pt-4 border-t border-gray-100">
                        {vmQuotaPct !== null && (
                          <div>
                            <div className="flex justify-between text-sm mb-1">
                              <span className="font-medium text-gray-700">VMs</span>
                              <span className="text-gray-500">
                                {vmCount} / {vmsLimit}
                              </span>
                            </div>
                            <div className="w-full bg-gray-200 rounded-full h-2">
                              <div
                                className="bg-primary-600 h-2 rounded-full"
                                style={{ width: `${vmQuotaPct}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {resourceLimits.map(({ label, limit }) => (
                          <div key={label} className="flex justify-between text-sm">
                            <span className="font-medium text-gray-700">{label}</span>
                            <span className="text-gray-500">Limit {limit}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "general",
              label: "General",
              icon: <Building2 className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <span className="font-semibold text-gray-900">General</span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!updateLink?.enabled}
                        title={!updateLink?.enabled ? updateLink?.reason : undefined}
                        onClick={openEdit}
                      >
                        <Pencil className="h-4 w-4 mr-1" /> Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!deleteLink?.enabled}
                        title={!deleteLink?.enabled ? deleteLink?.reason : undefined}
                        onClick={handleDelete}
                        className="text-error-600 hover:text-error-700 hover:bg-error-50"
                      >
                        {actionLoading === "delete" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <Trash2 className="h-4 w-4 mr-1" /> Delete
                          </>
                        )}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="space-y-0">
                      <DetailRow label="Name" value={tenant.name} />
                      <DetailRow label="Display name" value={tenant.displayName} />
                      <DetailRow label="Description" value={tenant.description} />
                      <DetailRow label="Status" value={tenant.status} />
                      <DetailRow label="Created" value={formatDetailDate(tenant.createdAt)} />
                      <DetailRow label="Updated" value={formatDetailDate(tenant.updatedAt)} />
                    </div>
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "datacenters",
              label: "Datacenters",
              icon: <Server className="h-4 w-4" />,
              badge: grantsTotal,
              content: (
                <Card bordered>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <span className="font-semibold text-gray-900">Datacenters</span>
                    <Button variant="secondary" size="sm" onClick={openAddDatacenterModal}>
                      <Plus className="h-4 w-4 mr-1" />
                      Add datacenter
                    </Button>
                  </CardHeader>
                  <CardContent className="p-0">
                    {grants ? (
                      <Table
                        columns={grantColumns}
                        data={grants.items ?? []}
                        emptyMessage="No datacenters assigned to this tenant."
                        overflowVisibleColumnKeys={["actions"]}
                      />
                    ) : (
                      <LoadError what="this tenant's datacenters" onRetry={fetchGrants} />
                    )}
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "network",
              label: "Network",
              icon: <Network className="h-4 w-4" />,
              content: <NetworkCard tenantId={id} tenantName={tenant.name} />,
            },
            {
              id: "idp",
              label: "IDP settings",
              icon: <Shield className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader className="flex flex-row items-center gap-2">
                    <span className="font-semibold text-gray-900">IDP settings</span>
                    <span className="text-xs text-gray-500 font-normal">(read-only)</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    {!settings?.idp ? (
                      <p className="text-sm text-gray-500 py-2">
                        No IDP settings or using system default.
                      </p>
                    ) : (
                      <div className="space-y-0">
                        <DetailRow label="Type" value={settings.idp.type} />
                        <DetailRow label="Issuer URL" value={settings.idp.issuerUrl} />
                        <DetailRow label="Metadata URL" value={settings.idp.metadataUrl} />
                        <DetailRow
                          label="Auto-provision users"
                          value={
                            settings.idp.autoProvisionUsers != null
                              ? String(settings.idp.autoProvisionUsers)
                              : "—"
                          }
                        />
                        <DetailRow
                          label="Just-in-time provisioning"
                          value={
                            settings.idp.justInTimeProvisioning != null
                              ? String(settings.idp.justInTimeProvisioning)
                              : "—"
                          }
                        />
                        <DetailRow
                          label="MFA enforced"
                          value={
                            settings.idp.mfaEnforced != null
                              ? String(settings.idp.mfaEnforced)
                              : "—"
                          }
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>
              ),
            },
            ...(hasCapability(LEASE_RULES)
              ? [
                  {
                    id: "leases",
                    label: "Leases",
                    icon: <CalendarClock className="h-4 w-4" />,
                    content: <LeaseRulesCard tenantId={id} />,
                  },
                ]
              : []),
            ...(hasCapability(BACKUPS) && can("backup", "managePolicies")
              ? [
                  {
                    id: "backups",
                    label: "Backups",
                    icon: <DatabaseBackup className="h-4 w-4" />,
                    content: <BackupRulesCard tenantId={id} />,
                  },
                ]
              : []),
            ...(hasCapability(APPROVALS) && can("approval", "manageRules")
              ? [
                  {
                    id: "approvals",
                    label: "Approvals",
                    icon: <ClipboardCheck className="h-4 w-4" />,
                    content: <ApprovalRulesCard tenantId={id} />,
                  },
                ]
              : []),
            {
              id: "users",
              label: "Users",
              icon: <Users className="h-4 w-4" />,
              badge: usersTotal,
              content: (
                <Card bordered>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <span className="font-semibold text-gray-900">Users</span>
                    <Button variant="secondary" size="sm" onClick={() => setAddUserModal(true)}>
                      <UserPlus className="h-4 w-4 mr-1" /> Add user
                    </Button>
                  </CardHeader>
                  <CardContent className="pt-2">
                    {!userList ? (
                      <LoadError what="this tenant's users" onRetry={fetchUsers} />
                    ) : !userList.items?.length ? (
                      <p className="text-sm text-gray-500 py-4">No users in this tenant.</p>
                    ) : (
                      <ul className="divide-y divide-gray-100">
                        {userList.items.map((u) => (
                          <li
                            key={`${u.user_id}:${u.role_name}:${u.group_name ?? ""}`}
                            className="py-3 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-medium text-gray-900">
                                {u.display_name || u.username || u.email || u.user_id}
                              </span>
                              {u.role_name && (
                                <Badge variant="secondary" className="ml-2">
                                  {u.role_name}
                                </Badge>
                              )}
                              {u.email && (
                                <span className="text-sm text-gray-500 block">{u.email}</span>
                              )}
                              {u.expires_at && (
                                <span className="text-sm text-gray-500 block">
                                  {new Date(u.expires_at) > new Date() ? "Ends" : "Ended"}{" "}
                                  {formatDetailDate(u.expires_at)}
                                </span>
                              )}
                            </div>
                            {u.group_name ? (
                              <span className="text-sm text-gray-500">
                                From group {u.group_name.replace(/^\//, "")}
                              </span>
                            ) : (
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => openUserRole(u)}
                                  disabled={actionLoading !== null}
                                >
                                  Edit role
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => handleRemoveUser(u.user_id)}
                                  disabled={actionLoading === `del-${u.user_id}`}
                                  className="text-error-600 hover:text-error-700 hover:bg-error-50"
                                >
                                  {actionLoading === `del-${u.user_id}` ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    "Remove"
                                  )}
                                </Button>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "audit",
              label: "Audit logs",
              icon: <FileText className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Audit logs</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="py-8 text-center text-gray-500">
                      <FileText className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                      <p className="text-sm">Audit log will be displayed here.</p>
                    </div>
                  </CardContent>
                </Card>
              ),
            },
            ...pluginTabs.map((module) => ({
              id: `plugin-${module.plugin}-${module.id}`,
              label: module.displayName,
              icon: <Plug className="h-4 w-4" />,
              lazy: true,
              content: (
                <Card bordered>
                  <CardContent className="pt-6">
                    <PluginModule
                      module={module}
                      tenant={{ id, name: tenant.displayName || tenant.name }}
                    />
                  </CardContent>
                </Card>
              ),
            })),
          ]}
        />
      </div>

      {/* Add datacenter wizard modal */}
      <AnimatePresence>
        {addDatacenterModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={closeAddDatacenterModal}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-surface rounded-xl border border-panel w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Add datacenter</h3>
                <button onClick={closeAddDatacenterModal} className="p-1 rounded hover:bg-gray-100">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex gap-2 mb-4 text-sm">
                <span
                  className={
                    addDcWizardStep === 0 ? "font-medium text-primary-600" : "text-gray-500"
                  }
                >
                  1. Select datacenter
                </span>
                <span className="text-gray-300">→</span>
                <span
                  className={
                    addDcWizardStep === 1 ? "font-medium text-primary-600" : "text-gray-500"
                  }
                >
                  2. Set limits
                </span>
                <span className="text-gray-300">→</span>
                <span
                  className={
                    addDcWizardStep === 2 ? "font-medium text-primary-600" : "text-gray-500"
                  }
                >
                  3. Settings
                </span>
              </div>
              {addDcError && (
                <p className="text-sm text-error-600 mb-3 bg-error-50 border border-error-200 rounded px-3 py-2">
                  {addDcError}
                </p>
              )}
              {addDcWizardStep === 0 && (
                <div className="space-y-3">
                  <p className="text-sm text-gray-500">
                    Choose a datacenter to grant this tenant access to. Already assigned datacenters
                    are not listed.
                  </p>
                  {addDcLoadingDatacenters ? (
                    <div className="flex items-center gap-2 py-6 text-gray-500">
                      <Loader2 className="h-5 w-5 animate-spin" /> Loading datacenters…
                    </div>
                  ) : availableDatacenters.length === 0 ? (
                    <p className="text-sm text-gray-500 py-4">
                      No datacenters available to add. All datacenters may already be assigned, or
                      none exist.
                    </p>
                  ) : (
                    <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-56 overflow-y-auto">
                      {availableDatacenters.map((dc) => (
                        <li key={dc.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDatacenterId(dc.id);
                              setAddDcVmClassesStr("");
                              setAddDcNetworkDomainsStr("");
                              setAddDcSelectedStorageClasses([]);
                              setAddDcStorageClassOptions([]);
                              setAddDcError(null);
                            }}
                            className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-gray-50 ${selectedDatacenterId === dc.id ? "bg-primary-50 border-l-2 border-primary-600" : ""}`}
                          >
                            <span className="font-medium text-gray-900">{dc.name}</span>
                            {dc.capacity &&
                              (dc.capacity.totalCpus != null ||
                                dc.capacity.totalMemoryGb != null) && (
                                <span className="text-xs text-gray-500">
                                  {[
                                    dc.capacity.totalCpus != null &&
                                      `${dc.capacity.totalCpus} CPUs`,
                                    dc.capacity.totalMemoryGb != null &&
                                      `${dc.capacity.totalMemoryGb} GB RAM`,
                                  ]
                                    .filter(Boolean)
                                    .join(", ")}
                                </span>
                              )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {addDcWizardStep === 1 && selectedDatacenterId && (
                <div className="space-y-4">
                  <p className="text-sm text-gray-500">
                    Set resource limits for this tenant in{" "}
                    <strong>
                      {availableDatacenters.find((dc) => dc.id === selectedDatacenterId)?.name ??
                        selectedDatacenterId}
                    </strong>
                    . Leave blank for no limit.
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={grantAccess}
                      onChange={(e) => setGrantAccess(e.target.checked)}
                      className="rounded border-gray-300"
                    />
                    <span className="text-sm font-medium text-gray-700">Grant access</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Max vCPUs
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={limitMaxCpus}
                        onChange={(e) => setLimitMaxCpus(e.target.value)}
                        placeholder="No limit"
                      />
                      <LimitHint hint={limitHint("cpu", limitMaxCpus)} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Max memory (GB)
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={limitMaxMemoryGb}
                        onChange={(e) => setLimitMaxMemoryGb(e.target.value)}
                        placeholder="No limit"
                        aria-label="Max memory (GB)"
                      />
                      <LimitHint hint={limitHint("memory", limitMaxMemoryGb)} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Max storage (GB)
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={limitMaxStorageGb}
                        onChange={(e) => setLimitMaxStorageGb(e.target.value)}
                        placeholder="No limit"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Max VMs
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={limitMaxVms}
                        onChange={(e) => setLimitMaxVms(e.target.value)}
                        placeholder="No limit"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Max volumes
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={limitMaxVolumes}
                        onChange={(e) => setLimitMaxVolumes(e.target.value)}
                        placeholder="No limit"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Max load balancers
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={limitMaxLoadBalancers}
                        onChange={(e) => setLimitMaxLoadBalancers(e.target.value)}
                        placeholder="No limit"
                      />
                    </div>
                  </div>
                </div>
              )}
              {addDcWizardStep === 2 && selectedDatacenterId && (
                <div className="space-y-4">
                  <p className="text-sm text-gray-500">
                    Configure datacenter settings for this tenant in{" "}
                    <strong>
                      {availableDatacenters.find((dc) => dc.id === selectedDatacenterId)?.name ??
                        selectedDatacenterId}
                    </strong>
                    .
                  </p>
                  {addDcSettingsLoading ? (
                    <div className="flex items-center gap-2 py-6 text-gray-500">
                      <Loader2 className="h-5 w-5 animate-spin" /> Loading settings…
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          VM classes (comma-separated)
                        </label>
                        <Input
                          value={addDcVmClassesStr}
                          onChange={(e) => setAddDcVmClassesStr(e.target.value)}
                          placeholder="e.g. default, large"
                        />
                      </div>
                      <div>
                        {addDcStorageClassOptions.length === 0 ? (
                          <p className="text-sm text-gray-500">
                            No provider-mapped storage classes found for this datacenter.
                          </p>
                        ) : (
                          <StorageClassMultiSelectDropdown
                            label="Storage classes"
                            options={addDcStorageClassOptions}
                            selected={addDcSelectedStorageClasses}
                            onChange={setAddDcSelectedStorageClasses}
                            disabled={addDcSettingsLoading}
                            pageSize={5}
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Network domains (comma-separated)
                        </label>
                        <Input
                          value={addDcNetworkDomainsStr}
                          onChange={(e) => setAddDcNetworkDomainsStr(e.target.value)}
                          placeholder="e.g. default, dmz"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2 mt-6">
                {addDcWizardStep === 0 ? (
                  <>
                    <Button variant="secondary" onClick={closeAddDatacenterModal}>
                      Cancel
                    </Button>
                    <Button
                      onClick={() => setAddDcWizardStep(1)}
                      disabled={
                        addDcLoadingDatacenters ||
                        !selectedDatacenterId ||
                        availableDatacenters.length === 0
                      }
                    >
                      Next: Set limits
                    </Button>
                  </>
                ) : addDcWizardStep === 1 ? (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => setAddDcWizardStep(0)}
                      disabled={addDcSubmitting}
                    >
                      Back
                    </Button>
                    <Button
                      onClick={() => setAddDcWizardStep(2)}
                      disabled={addDcSubmitting || !selectedDatacenterId}
                    >
                      Next: Settings
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => setAddDcWizardStep(1)}
                      disabled={addDcSubmitting}
                    >
                      Back
                    </Button>
                    <Button onClick={handleCreateTenantDatacenterGrant} disabled={addDcSubmitting}>
                      {addDcSubmitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        "Add datacenter"
                      )}
                    </Button>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit grant limits modal */}
      <AnimatePresence>
        {editGrantLimitsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={() => setEditGrantLimitsModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-surface rounded-xl border border-panel w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">
                  Edit resource limits —{" "}
                  {editGrantLimitsModal.datacenter?.name ?? editGrantLimitsModal.datacenterId}
                </h3>
                <button
                  onClick={() => setEditGrantLimitsModal(null)}
                  className="p-1 rounded hover:bg-gray-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {editGrantError && (
                <p className="text-sm text-error-600 mb-3 bg-error-50 border border-error-200 rounded px-3 py-2">
                  {editGrantError}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Max vCPUs</label>
                  <Input
                    type="number"
                    min={0}
                    value={editLimitsForm.maxCpus ?? ""}
                    onChange={(e) => setEditLimitsForm((f) => ({ ...f, maxCpus: e.target.value }))}
                    placeholder="No limit"
                    aria-label="Max vCPUs"
                  />
                  <LimitHint
                    hint={limitHint(
                      "cpu",
                      editLimitsForm.maxCpus ?? "",
                      editGrantLimitsModal.limits?.maxCpus
                    )}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Max memory (GB)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={editLimitsForm.maxMemoryGb ?? ""}
                    onChange={(e) =>
                      setEditLimitsForm((f) => ({ ...f, maxMemoryGb: e.target.value }))
                    }
                    placeholder="No limit"
                    aria-label="Max memory (GB)"
                  />
                  <LimitHint
                    hint={limitHint(
                      "memory",
                      editLimitsForm.maxMemoryGb ?? "",
                      editGrantLimitsModal.limits?.maxMemoryGb
                    )}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Max storage (GB)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={editLimitsForm.maxStorageGb ?? ""}
                    onChange={(e) =>
                      setEditLimitsForm((f) => ({ ...f, maxStorageGb: e.target.value }))
                    }
                    placeholder="No limit"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Max VMs</label>
                  <Input
                    type="number"
                    min={0}
                    value={editLimitsForm.maxVms ?? ""}
                    onChange={(e) => setEditLimitsForm((f) => ({ ...f, maxVms: e.target.value }))}
                    placeholder="No limit"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Max volumes
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={editLimitsForm.maxVolumes ?? ""}
                    onChange={(e) =>
                      setEditLimitsForm((f) => ({ ...f, maxVolumes: e.target.value }))
                    }
                    placeholder="No limit"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Max load balancers
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={editLimitsForm.maxLoadBalancers ?? ""}
                    onChange={(e) =>
                      setEditLimitsForm((f) => ({ ...f, maxLoadBalancers: e.target.value }))
                    }
                    placeholder="No limit"
                  />
                </div>
              </div>
              {hasCapability(GUARANTEES) && (
                <fieldset className="mt-4">
                  <legend className="mb-2 text-sm font-medium text-gray-700">
                    Guaranteed part of the limits
                  </legend>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["cpu", "cpuPercent", "Guaranteed CPU (%)"],
                        ["memory", "memoryPercent", "Guaranteed memory (%)"],
                      ] as const
                    ).map(([resource, field, label]) => (
                      <div key={field}>
                        <Input
                          label={label}
                          aria-label={label}
                          type="number"
                          min={0}
                          max={100}
                          value={editLimitsForm[field] ?? ""}
                          onChange={(e) =>
                            setEditLimitsForm((f) => ({ ...f, [field]: e.target.value }))
                          }
                          placeholder="0"
                        />
                        <LimitHint hint={shareHint(resource)} />
                      </div>
                    ))}
                  </div>
                </fieldset>
              )}
              {editDeviceTypes.length > 0 && (
                <fieldset className="mt-4">
                  <legend className="mb-2 text-sm font-medium text-gray-700">
                    Devices that its VMs can have
                  </legend>
                  <div className="grid grid-cols-2 gap-3">
                    {editDeviceTypes.map(({ name }) => (
                      <Input
                        key={name}
                        label={name}
                        aria-label={`Devices of the type ${name}`}
                        type="number"
                        min={0}
                        value={editDeviceLimits[name] ?? ""}
                        onChange={(e) =>
                          setEditDeviceLimits((all) => ({ ...all, [name]: e.target.value }))
                        }
                        placeholder="None"
                      />
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="flex justify-end gap-2 mt-6">
                <Button variant="secondary" onClick={() => setEditGrantLimitsModal(null)}>
                  Cancel
                </Button>
                <Button onClick={handleUpdateGrantLimits} disabled={editGrantSubmitting}>
                  {editGrantSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Save limits"
                  )}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit grant settings modal */}
      <AnimatePresence>
        {editGrantSettingsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={() => setEditGrantSettingsModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-surface rounded-xl border border-panel w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">
                  Edit datacenter settings —{" "}
                  {editGrantSettingsModal.datacenter?.name ?? editGrantSettingsModal.datacenterId}
                </h3>
                <button
                  onClick={() => setEditGrantSettingsModal(null)}
                  className="p-1 rounded hover:bg-gray-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-sm text-gray-500 mb-3">
                Override settings for this tenant in this datacenter.
              </p>
              {editGrantError && (
                <p className="text-sm text-error-600 mb-3 bg-error-50 border border-error-200 rounded px-3 py-2">
                  {editGrantError}
                </p>
              )}
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">VM classes</label>
                  <Input
                    value={editSettingsForm.vmClassesStr}
                    onChange={(e) =>
                      setEditSettingsForm((f) => ({ ...f, vmClassesStr: e.target.value }))
                    }
                    placeholder="e.g. default, large"
                  />
                </div>
                <div>
                  {editSettingsLoading ? (
                    <div className="flex items-center gap-2 py-2 text-sm text-gray-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading provider storage classes…
                    </div>
                  ) : editStorageClassOptions.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      No provider-mapped storage classes found for this datacenter.
                    </p>
                  ) : (
                    <StorageClassMultiSelectDropdown
                      label="Storage classes"
                      options={editStorageClassOptions}
                      selected={editSettingsForm.selectedStorageClasses}
                      onChange={(next) =>
                        setEditSettingsForm((f) => ({ ...f, selectedStorageClasses: next }))
                      }
                      disabled={editSettingsLoading}
                      pageSize={5}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Network domains
                  </label>
                  <Input
                    value={editSettingsForm.networkDomainsStr}
                    onChange={(e) =>
                      setEditSettingsForm((f) => ({ ...f, networkDomainsStr: e.target.value }))
                    }
                    placeholder="e.g. default, dmz"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <Button variant="secondary" onClick={() => setEditGrantSettingsModal(null)}>
                  Cancel
                </Button>
                <Button onClick={handleUpdateGrantSettings} disabled={editGrantSubmitting}>
                  {editGrantSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Save settings"
                  )}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit modal */}
      <AnimatePresence>
        {editModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={() => setEditModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface rounded-xl border border-panel w-full max-w-md p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Edit tenant</h3>
                <button
                  onClick={() => setEditModal(false)}
                  className="p-1 rounded hover:bg-gray-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Name cannot be changed. You can update display name and description.
              </p>
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Display name
                  </label>
                  <Input
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    placeholder="Display name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Description
                  </label>
                  <Input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Description"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <Button variant="secondary" onClick={() => setEditModal(false)}>
                  Cancel
                </Button>
                <Button onClick={handleUpdate} disabled={actionLoading === "update"}>
                  {actionLoading === "update" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Save"
                  )}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit user role modal */}
      <AnimatePresence>
        {userRoleModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={() => setUserRoleModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-surface rounded-xl border border-panel w-full max-w-md p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">Edit user role</h3>
                <button
                  onClick={() => setUserRoleModal(null)}
                  className="p-1 rounded hover:bg-gray-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-sm text-gray-600 mb-2">
                {userRoleModal.user.display_name || userRoleModal.user.username} —{" "}
                {userRoleModal.user.role_name}
              </p>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">Role</label>
                {rolesError ? (
                  <LoadError what="roles" message={rolesError} onRetry={loadTenantRoles} />
                ) : (
                  <Select
                    aria-label="Role"
                    fullWidth
                    value={userRoleModal.newRole}
                    onChange={(newRole) => setUserRoleModal({ ...userRoleModal, newRole })}
                    placeholder="Choose a role"
                    options={tenantRoles.map((role) => ({
                      value: role.name,
                      label: role.description ? `${role.description} (${role.name})` : role.name,
                    }))}
                  />
                )}
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <Button variant="secondary" onClick={() => setUserRoleModal(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={handleUpdateUserRole}
                  disabled={actionLoading !== null || !userRoleModal.newRole.trim()}
                >
                  {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {temporaryAccessModal && currentUser && (
        <TemporaryAccessModal
          tenantId={id}
          tenantName={tenant.displayName || tenant.name}
          userId={currentUser.id}
          onClose={() => setTemporaryAccessModal(false)}
          onGranted={fetchUsers}
        />
      )}

      {addUserModal && (
        <AddUsersModal
          scope={{ type: "tenant", tenantId: id }}
          existingExternalIds={(userList?.items ?? []).flatMap((u) =>
            u.group_name ? [] : (u.external_id ?? [])
          )}
          onClose={() => setAddUserModal(false)}
          onAdded={fetchUsers}
        />
      )}
    </div>
  );
}
