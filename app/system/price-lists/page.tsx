"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { PriceListModal } from "@/components/showback/PriceListModal";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { apiDelete, apiGet } from "@/lib/api";
import { useCapabilities } from "@/lib/capabilities-context";
import { formatDay, formatPrice, type PriceList } from "@/lib/showback";
import type { ComputeProfile } from "@/lib/vm";

const STATUS = {
  CURRENT: { label: "Current", variant: "success" },
  SCHEDULED: { label: "Scheduled", variant: "info" },
  PAST: { label: "Past", variant: "secondary" },
} as const;

type Editing = { priceList: PriceList | null; template?: PriceList };

/** Items of a list, or none when it cannot be read: the form also works without them. */
async function optionalItems<T>(path: string): Promise<T[]> {
  try {
    return (await apiGet<{ items?: T[] }>(path)).items ?? [];
  } catch {
    return [];
  }
}

export default function PriceListsPage() {
  const { can } = useCapabilities();
  const canManage = can("showback", "managePrices");
  const [priceLists, setPriceLists] = useState<PriceList[]>([]);
  const [computeProfiles, setComputeProfiles] = useState<ComputeProfile[]>([]);
  const [storageClasses, setStorageClasses] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [lists, profiles, classes] = await Promise.all([
        apiGet<PriceList[]>("/api/v1/price-lists"),
        optionalItems<ComputeProfile>("/api/v1/compute-profiles?perPage=100"),
        optionalItems<{ name: string }>("/api/v1/storage-classes?perPage=100"),
      ]);
      setPriceLists(lists);
      setComputeProfiles(profiles);
      setStorageClasses(classes.map((c) => c.name));
    } catch (error) {
      setPriceLists([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (prices: PriceList) => {
    if (!window.confirm(`Delete the price list from ${formatDay(prices.effectiveFrom)}?`)) return;
    try {
      await apiDelete(`/api/v1/price-lists/${prices.id}`);
      await load();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to delete the price list.");
    }
  };

  const price = (key: "cpuPrice" | "memoryGbPrice" | "storageGbPrice" | "floatingIpPrice") => ({
    key,
    cell: (row: PriceList) => (
      <span className="tabular-nums">{formatPrice(row[key], row.currency)}</span>
    ),
  });

  const columns: Column<PriceList>[] = [
    {
      key: "effectiveFrom",
      header: "Applies from",
      sortable: true,
      cell: (row) => (
        <span className="font-medium text-content">{formatDay(row.effectiveFrom)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <Badge variant={STATUS[row.status].variant}>{STATUS[row.status].label}</Badge>,
    },
    { header: "CPU", ...price("cpuPrice") },
    { header: "GB memory", ...price("memoryGbPrice") },
    { header: "GB storage", ...price("storageGbPrice") },
    { header: "Floating IP", ...price("floatingIpPrice") },
    {
      key: "own",
      header: "Own prices",
      cell: (row) =>
        `Sizes: ${row.sizePrices.length}, storage classes: ${row.storageClassPrices.length}`,
    },
    { key: "note", header: "Note", cell: (row) => row.note || "—" },
    {
      key: "actions",
      header: "",
      cell: (row) =>
        canManage && row.editable ? (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing({ priceList: row })}>
              Edit
            </Button>
            <Button variant="secondary" size="sm" onClick={() => remove(row)}>
              Delete
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Price lists"
          description="Prices per month for VMs, storage and floating IPs. A price list that has been used cannot change, so the costs of earlier months stay as they are."
          actions={
            canManage && (
              <Button
                leftIcon={<Plus size={16} />}
                disabled={isLoading || !!loadError}
                onClick={() => setEditing({ priceList: null, template: priceLists[0] })}
              >
                New price list
              </Button>
            )
          }
        />
        <DataRegion>
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="price lists" message={loadError} onRetry={load} />
          ) : (
            <Table
              itemLabel="price lists"
              columns={columns}
              data={priceLists}
              getRowId={(row: PriceList) => row.id}
              emptyMessage="No price list yet. Costs are shown once you add one."
            />
          )}
        </DataRegion>
        {editing && (
          <PriceListModal
            {...editing}
            computeProfiles={computeProfiles}
            storageClasses={storageClasses}
            onClose={() => setEditing(null)}
            onSaved={load}
          />
        )}
      </div>
    </div>
  );
}
