"use client";

import { useState, useEffect } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { Table, type Column, type TableSegment } from "@/components/ui/organisms/table";
import { SummaryBand, type SummaryItem } from "@/components/ui/organisms/summary-band";
import { CapacityMeter } from "@/components/ui/molecules/capacity-meter";
import { HealthBadge, formatNodes } from "@/components/datacenter/HealthBadge";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { LoadError } from "@/components/ui/molecules/load-error";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Badge } from "@/components/ui/atoms/badge";
import { Dropdown, DropdownOption } from "@/components/ui/molecules/dropdown";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { OvercommitSwitch } from "@/components/datacenter/OvercommitSwitch";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, X, Loader2, CheckCircle2, Trash2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { apiGet, apiPost } from "@/lib/api";
import { useOpenFromQuery } from "@/lib/use-open-from-query";
import { executeLinkAction } from "@/lib/api";
import {
  buildRowActionOptions,
  findLink,
  normalizeEntityLinks,
  getNavigationPath,
} from "@/lib/hateoas";
import {
  formatGb,
  formatNumber,
  isNearCapacity,
  measuredCapacity,
  usageRatio,
} from "@/lib/capacity";
import { providerTypeLabel } from "@/lib/provider-type";
import type { DatacenterCapacity, DatacenterDetail, DatacenterHealth } from "@/types/datacenter";
import type { Link as ApiLink } from "@/types/provider";

interface Datacenter {
  id: string;
  name: string;
  type: string;
  region: string;
  description: string;
  nodeCluster: string;
  capacity: DatacenterCapacity;
  health?: DatacenterHealth;
  /** Lets the text filter match the health label. */
  healthStatus: string;
  updatedAt: string;
  _links: ApiLink[];
}

const SEGMENTS: TableSegment<Datacenter>[] = [
  { id: "all", label: "All", matches: () => true },
  { id: "available", label: "Available", matches: (row) => !isNearCapacity(row.capacity) },
  { id: "near-capacity", label: "Near capacity", matches: (row) => isNearCapacity(row.capacity) },
];

function formatUpdated(value: string): string {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function sumCapacity(rows: Datacenter[], key: keyof DatacenterCapacity): number {
  return rows.reduce((total, row) => total + (row.capacity[key] ?? 0), 0);
}

function summarize(rows: Datacenter[]): SummaryItem[] {
  const usage = (
    label: string,
    usedKey: keyof DatacenterCapacity,
    totalKey: keyof DatacenterCapacity,
    format: (value: number) => string
  ): SummaryItem => {
    const measured = rows.filter((row) => row.capacity[usedKey] !== undefined);
    if (measured.length === 0) return { label, value: "—", hint: "No reading yet" };
    const used = sumCapacity(measured, usedKey);
    const total = sumCapacity(measured, totalKey);
    return { label, value: format(used), hint: `of ${format(total)}`, usage: { used, total } };
  };
  const unhealthy = rows.filter(
    (row) => row.healthStatus === "DEGRADED" || row.healthStatus === "DOWN"
  ).length;
  const nearlyFull = rows.filter((row) => isNearCapacity(row.capacity)).length;

  return [
    {
      label: "Datacenters",
      value: formatNumber(rows.length),
      hint:
        [unhealthy > 0 && `${unhealthy} unhealthy`, nearlyFull > 0 && `${nearlyFull} near capacity`]
          .filter(Boolean)
          .join(", ") || undefined,
    },
    usage("CPUs in use", "usedCpus", "totalCpus", formatNumber),
    usage("Memory in use", "usedMemoryGb", "totalMemoryGb", formatGb),
    usage("Storage in use", "usedStorageGb", "totalStorageGb", formatGb),
  ];
}

export default function DatacentersPage() {
  const router = useRouter();
  const [datacenters, setDatacenters] = useState<Datacenter[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleViewDetails = (row: Datacenter, event: React.MouseEvent) => {
    const href = `/system/datacenters/${row.id}`;
    // A plain click opens the drawer. Ctrl or Cmd opens the full page in a new tab, like a link.
    if (event.ctrlKey || event.metaKey) window.open(href, "_blank", "noopener");
    else router.push(href, { scroll: false });
  };

  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Wizard state
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [datacenterName, setDatacenterName] = useState<string>("");
  const [datacenterDescription, setDatacenterDescription] = useState<string>("");
  const [providerTypeFilter, setProviderTypeFilter] = useState<string>("");
  const [selectedProviderId, setSelectedProviderId] = useState<string>("");
  const [selectedNodeClusterId, setSelectedNodeClusterId] = useState<string>("");
  const [totalCpus, setTotalCpus] = useState<string>("1000");
  const [totalMemoryGb, setTotalMemoryGb] = useState<string>("4096");
  const [totalStorageGb, setTotalStorageGb] = useState<string>("20000");
  const [allowsOvercommit, setAllowsOvercommit] = useState(false);
  const [providers, setProviders] = useState<{ id: string; name: string; type?: string }[]>([]);
  const [clusters, setClusters] = useState<{ id: string; name: string }[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [loadingClusters, setLoadingClusters] = useState(false);

  // Fetch datacenters on mount
  useEffect(() => {
    fetchDatacenters();
  }, []);

  const fetchDatacenters = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet("/api/v1/datacenters?perPage=200");
      // API returns { total, page, perPage, items: [...] }
      const datacentersList = Array.isArray(data) ? data : data?.items || [];

      // Map backend data to frontend Datacenter interface; preserve _links from backend (HateoasLinkEnrichmentAdvice)
      const mappedDatacenters = datacentersList.map((dc: DatacenterDetail): Datacenter => ({
        id: dc.id,
        name: dc.name,
        type: dc.settings?.providerType || "libvirt",
        region: dc.metadata?.region || "",
        description: dc.description || "",
        nodeCluster: dc.nodeCluster?.name ?? "",
        capacity: measuredCapacity(dc),
        health: dc.health,
        healthStatus: dc.health?.status ?? "UNKNOWN",
        updatedAt: dc.updatedAt || "",
        _links: normalizeEntityLinks(dc),
      }));

      setDatacenters(mappedDatacenters);
    } catch (error) {
      console.error("Error fetching datacenters:", error);
      setDatacenters([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRowAction = async (rel: string, datacenter: Datacenter, link?: ApiLink) => {
    if (!link) return;
    if (
      rel === "delete" &&
      !window.confirm(`Are you sure you want to delete datacenter "${datacenter.name}"?`)
    ) {
      return;
    }
    try {
      if (rel === "self" && link.method === "GET") {
        const path = getNavigationPath(link);
        window.location.href = path.startsWith("http") ? path : path;
        return;
      }
      await executeLinkAction(
        link,
        link.method !== "GET" && link.method !== "DELETE" ? {} : undefined
      );
      if (["delete", "edit", "update"].includes(rel)) {
        await fetchDatacenters();
      }
    } catch (error) {
      console.error(`Datacenter action ${rel} failed:`, error);
      alert(`Failed: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  };

  const getContextMenuOptions = (datacenter: Datacenter): DropdownOption[] =>
    buildRowActionOptions(
      datacenter,
      "datacenter",
      normalizeEntityLinks(datacenter),
      handleRowAction
    );

  const handleBulkDelete = async (rows: Datacenter[], clearSelection: () => void) => {
    const names = rows.map((row) => row.name).join(", ");
    if (!window.confirm(`Delete ${rows.length} datacenter(s)? ${names}`)) return;

    setIsBulkDeleting(true);
    const failed: string[] = [];
    for (const row of rows) {
      const link = findLink(row._links, "delete");
      try {
        if (!link?.enabled) throw new Error(link?.reason ?? "Not available");
        await executeLinkAction(link);
      } catch (error) {
        failed.push(`${row.name}: ${error instanceof Error ? error.message : "Unknown error"}`);
      }
    }
    setIsBulkDeleting(false);
    clearSelection();
    await fetchDatacenters();
    if (failed.length > 0) alert(`Could not delete:\n${failed.join("\n")}`);
  };

  const handleOpenWizard = async () => {
    setIsWizardOpen(true);
    setProviders([]);
    setClusters([]);
    setSelectedProviderId("");
    setSelectedNodeClusterId("");
    await fetchProviders();
  };

  const fetchProviders = async () => {
    setLoadingProviders(true);
    try {
      const data = await apiGet("/api/v1/providers?perPage=200");
      const list = Array.isArray(data) ? data : (data?.items ?? []);
      setProviders(list.map((p: any) => ({ id: p.id, name: p.name, type: p.type })));
    } catch (e) {
      console.error("Failed to fetch providers", e);
      setProviders([]);
    } finally {
      setLoadingProviders(false);
    }
  };

  const fetchClustersForProvider = async (providerId: string) => {
    if (!providerId) {
      setClusters([]);
      return;
    }
    setLoadingClusters(true);
    try {
      const data = await apiGet(`/api/v1/providers/${providerId}/node-clusters?perPage=200`);
      const list = Array.isArray(data) ? data : (data?.items ?? []);
      setClusters(list.map((c: any) => ({ id: c.id, name: c.name })));
    } catch (e) {
      console.error("Failed to fetch node clusters", e);
      setClusters([]);
    } finally {
      setLoadingClusters(false);
    }
  };

  useOpenFromQuery("add", handleOpenWizard);

  const handleCloseWizard = () => {
    setIsWizardOpen(false);
    setDatacenterName("");
    setDatacenterDescription("");
    setProviderTypeFilter("");
    setSelectedProviderId("");
    setSelectedNodeClusterId("");
    setTotalCpus("1000");
    setTotalMemoryGb("4096");
    setTotalStorageGb("20000");
    setAllowsOvercommit(false);
    setClusters([]);
  };

  const filteredProviders =
    providerTypeFilter === ""
      ? providers
      : providers.filter((p) => String(p.type).toLowerCase() === providerTypeFilter.toLowerCase());

  const handleSaveDatacenter = async () => {
    if (!datacenterName.trim()) {
      alert("Datacenter name is required");
      return;
    }
    if (!selectedNodeClusterId) {
      alert("Please select a node cluster");
      return;
    }
    const cpus = parseInt(totalCpus, 10);
    const mem = parseInt(totalMemoryGb, 10);
    const storage = parseInt(totalStorageGb, 10);
    if (isNaN(cpus) || cpus < 1 || isNaN(mem) || mem < 1 || isNaN(storage) || storage < 1) {
      alert("Capacity must be positive numbers (CPUs, memory GB, storage GB)");
      return;
    }

    setIsSaving(true);
    try {
      const datacenterData = {
        name: datacenterName.trim(),
        description: datacenterDescription.trim() || undefined,
        nodeClusterId: selectedNodeClusterId,
        capacity: {
          totalCpus: cpus,
          totalMemoryGb: mem,
          totalStorageGb: storage,
        },
        settings: {
          vmClasses: ["small", "medium", "large"],
          networkDomains: ["private", "public"],
          memoryOvercommitAllowed: allowsOvercommit,
        },
      };

      await apiPost("/api/v1/datacenters", datacenterData);
      await fetchDatacenters();
      handleCloseWizard();
    } catch (error) {
      console.error("Error creating datacenter:", error);
      let errorMessage = "Failed to create datacenter";
      if (error instanceof Error) {
        errorMessage = error.message;
        const match = errorMessage.match(/"message"\s*:\s*"([^"]+)"/);
        if (match) errorMessage = match[1];
      }
      alert(errorMessage);
    } finally {
      setIsSaving(false);
    }
  };

  const usageColumn = (
    key: string,
    header: string,
    usedKey: keyof DatacenterCapacity,
    totalKey: keyof DatacenterCapacity,
    format: (value: number) => string
  ): Column<Datacenter> => ({
    key,
    header,
    sortable: true,
    sortValue: (row) => usageRatio(row.capacity[usedKey], row.capacity[totalKey]),
    cell: (row) => (
      <CapacityMeter
        layout="inline"
        label={`${header} in use`}
        used={row.capacity[usedKey]}
        total={row.capacity[totalKey]}
        format={format}
      />
    ),
  });

  const columns: Column<Datacenter>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (row) => (
        <div className="max-w-[11rem]">
          <NextLink
            href={`/system/datacenters/${row.id}`}
            scroll={false}
            className="block truncate font-medium text-content hover:text-accent-ink hover:underline"
          >
            {row.name}
          </NextLink>
          <span className="block truncate font-mono text-xs text-console-muted" title={row.id}>
            {row.id}
          </span>
        </div>
      ),
    },
    {
      key: "type",
      header: "Provider",
      sortable: true,
      cell: (row) => <Badge variant="info">{providerTypeLabel(row.type)}</Badge>,
    },
    {
      key: "healthStatus",
      header: "Health",
      sortable: true,
      cell: (row) => (
        <div>
          <HealthBadge health={row.health} />
          {!!row.health?.nodeCount && (
            <span className="mt-0.5 block whitespace-nowrap text-xs text-console-muted">
              {formatNodes(row.health)} nodes
            </span>
          )}
        </div>
      ),
    },
    {
      key: "region",
      header: "Region",
      sortable: true,
      cell: (row) => <span className="text-content-secondary">{row.region || "—"}</span>,
    },
    usageColumn("cpu", "CPU", "usedCpus", "totalCpus", formatNumber),
    usageColumn("memory", "Memory", "usedMemoryGb", "totalMemoryGb", formatGb),
    usageColumn("storage", "Storage", "usedStorageGb", "totalStorageGb", formatGb),
    {
      key: "updatedAt",
      header: "Updated",
      hiddenByDefault: true,
      sortable: true,
      cell: (row) => <span className="text-console-muted">{formatUpdated(row.updatedAt)}</span>,
    },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex justify-end">
          <Dropdown
            trigger={<RowActionsTrigger title={`Actions for ${row.name}`} />}
            options={getContextMenuOptions(row)}
            position="right"
            usePortal={true}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Datacenters"
          description="Manage and monitor your cloud infrastructure datacenters"
          actions={
            <Button onClick={handleOpenWizard} leftIcon={<Plus size={16} />}>
              Add Datacenter
            </Button>
          }
        />

        {!isLoading && datacenters.length > 0 && <SummaryBand items={summarize(datacenters)} />}

        <DataRegion>
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="datacenters" message={loadError} onRetry={fetchDatacenters} />
          ) : (
            <Table
              columns={columns}
              data={datacenters}
              emptyMessage="No datacenters configured"
              onRowClick={handleViewDetails}
              overflowVisibleColumnKeys={["actions"]}
              segments={SEGMENTS}
              getRowId={(row: Datacenter) => row.id}
              itemLabel="datacenters"
              filterPlaceholder="Search by name, ID or region"
              bulkActions={(rows: Datacenter[], clearSelection) => (
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Trash2 size={14} />}
                  isLoading={isBulkDeleting}
                  onClick={() => handleBulkDelete(rows, clearSelection)}
                >
                  Delete
                </Button>
              )}
            />
          )}
        </DataRegion>
      </div>

      {/* Add Datacenter Wizard Modal */}
      <AnimatePresence mode="wait">
        {isWizardOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-surface rounded-xl border border-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h2 className="text-xl font-semibold text-gray-900">Add Datacenter</h2>
                <button
                  onClick={handleCloseWizard}
                  className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <X className="h-5 w-5 text-gray-500" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Provider type (filter)
                  </label>
                  <select
                    className="console-control h-9 w-full rounded-lg px-3 text-sm"
                    value={providerTypeFilter}
                    onChange={(e) => setProviderTypeFilter(e.target.value)}
                  >
                    <option value="">All</option>
                    <option value="libvirt">Libvirt</option>
                    <option value="proxmox">Proxmox</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Provider *</label>
                  <select
                    className="console-control h-9 w-full rounded-lg px-3 text-sm"
                    value={selectedProviderId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedProviderId(id);
                      setSelectedNodeClusterId("");
                      fetchClustersForProvider(id);
                    }}
                    disabled={loadingProviders}
                  >
                    <option value="">Select provider</option>
                    {filteredProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.type ? `(${p.type})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Node cluster *
                  </label>
                  <select
                    className="console-control h-9 w-full rounded-lg px-3 text-sm"
                    value={selectedNodeClusterId}
                    onChange={(e) => setSelectedNodeClusterId(e.target.value)}
                    disabled={!selectedProviderId || loadingClusters}
                  >
                    <option value="">Select node cluster</option>
                    {clusters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Datacenter name *
                  </label>
                  <Input
                    type="text"
                    placeholder="My Datacenter"
                    value={datacenterName}
                    onChange={(e) => setDatacenterName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Description
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. Virginia, USA"
                    value={datacenterDescription}
                    onChange={(e) => setDatacenterDescription(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Total CPUs *
                    </label>
                    <Input
                      type="number"
                      min={1}
                      placeholder="1000"
                      value={totalCpus}
                      onChange={(e) => setTotalCpus(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Memory (GB) *
                    </label>
                    <Input
                      type="number"
                      min={1}
                      placeholder="4096"
                      value={totalMemoryGb}
                      onChange={(e) => setTotalMemoryGb(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Storage (GB) *
                    </label>
                    <Input
                      type="number"
                      min={1}
                      placeholder="20000"
                      value={totalStorageGb}
                      onChange={(e) => setTotalStorageGb(e.target.value)}
                    />
                  </div>
                </div>
                <OvercommitSwitch checked={allowsOvercommit} onChange={setAllowsOvercommit} />
              </div>
              <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4 flex justify-end gap-3">
                <Button variant="secondary" onClick={handleCloseWizard}>
                  Cancel
                </Button>
                <Button onClick={handleSaveDatacenter} disabled={isSaving}>
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      Save & Continue
                      <CheckCircle2 className="h-4 w-4 ml-2" />
                    </>
                  )}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
