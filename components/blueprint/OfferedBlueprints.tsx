"use client";

import { useCallback, useState } from "react";
import { DeployBlueprintModal } from "@/components/blueprint/DeployBlueprintModal";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import type { Column } from "@/components/ui/organisms/table";
import { fetchOfferedBlueprints } from "@/lib/api/published-blueprints";
import { useCapabilities } from "@/lib/capabilities-context";
import { useLoaded } from "@/lib/use-loaded";
import type { OfferedBlueprint } from "@/types/published-blueprint";

/** The published blueprints that a tenant can deploy, each in its newest version. */
export function OfferedBlueprints({ tenantId }: { tenantId: string }) {
  const { can } = useCapabilities();
  const blueprints = useLoaded(useCallback(() => fetchOfferedBlueprints(tenantId), [tenantId]));
  const [deploying, setDeploying] = useState<OfferedBlueprint | null>(null);

  const columns: Column<OfferedBlueprint>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (row) => (
        <>
          <span className="font-medium text-content">{row.name}</span>
          {row.description && (
            <span className="block max-w-72 truncate text-sm text-console-muted">
              {row.description}
            </span>
          )}
        </>
      ),
    },
    {
      key: "version",
      header: "Version",
      cell: (row) => (
        <>
          {row.version}
          {row.notes && (
            <span className="block max-w-72 truncate text-sm text-console-muted" title={row.notes}>
              {row.notes}
            </span>
          )}
        </>
      ),
    },
    {
      key: "owner",
      header: "From",
      sortable: true,
      cell: (row) => (row.owner === "PLATFORM" ? "Platform" : "This tenant"),
    },
    {
      key: "publishedAt",
      header: "Published",
      sortable: true,
      cell: (row) => formatDetailDate(row.publishedAt),
    },
  ];
  if (can("blueprint", "deploy")) {
    columns.push({
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            aria-label={`Deploy ${row.name}`}
            onClick={() => setDeploying(row)}
          >
            Deploy
          </Button>
        </div>
      ),
    });
  }

  return (
    <section className="mb-8" aria-label="Published blueprints">
      <h2 className="mb-3 text-lg font-semibold text-content">Published blueprints</h2>
      <DataRegion>
        <ResourceTable
          what="published blueprints"
          loaded={blueprints}
          columns={columns}
          filterPlaceholder="Search by name"
          emptyMessage="No published blueprints for this tenant yet"
        />
      </DataRegion>
      {deploying && (
        <DeployBlueprintModal
          onClose={() => setDeploying(null)}
          tenantId={tenantId}
          blueprint={deploying}
        />
      )}
    </section>
  );
}
