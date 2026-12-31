"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Table, type Column } from "@/components/ui/organisms/table";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Button } from "@/components/ui/atoms/button";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { BlueprintFormModal } from "@/components/blueprint/BlueprintFormModal";
import { DeleteBlueprintModal } from "@/components/blueprint/DeleteBlueprintModal";
import { DeployBlueprintModal } from "@/components/blueprint/DeployBlueprintModal";
import { OfferedBlueprints } from "@/components/blueprint/OfferedBlueprints";
import { fetchBlueprints } from "@/lib/api/blueprints";
import { useCapabilities } from "@/lib/capabilities-context";
import { useProductInfo } from "@/lib/product-info-context";
import { PUBLISHED_BLUEPRINTS } from "@/lib/published-blueprints";
import { useTenantId } from "@/lib/use-tenant-id";
import type { Blueprint } from "@/types/blueprint";

type OpenDialog = { kind: "create" } | { kind: "edit" | "delete" | "deploy"; blueprint: Blueprint };

export default function TenantBlueprintsPage() {
  const { tenantId } = useTenantId();
  const { can } = useCapabilities();
  const [blueprints, setBlueprints] = useState<Blueprint[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const hasPublished = useProductInfo().hasCapability(PUBLISHED_BLUEPRINTS);
  const canManage = can("blueprint", "manage");
  const canDeploy = can("blueprint", "deploy");

  const load = useCallback(async () => {
    if (!tenantId) {
      setBlueprints([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      setBlueprints(await fetchBlueprints(tenantId));
    } catch (error) {
      setBlueprints([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    // A dialog belongs to the tenant it was opened in.
    setDialog(null);
    void load();
  }, [load]);

  const columns: Column<Blueprint>[] = [
    {
      key: "name",
      header: "Name",
      cell: (row) => <span className="font-medium text-content">{row.name}</span>,
      sortable: true,
    },
    {
      key: "description",
      header: "Description",
      cell: (row) => (
        <span className="block max-w-72 truncate text-sm text-console-muted">
          {row.description || "—"}
        </span>
      ),
    },
    {
      key: "inputs",
      header: "Inputs",
      cell: (row) => (
        <span className="block max-w-56 truncate text-sm text-console-muted">
          {row.inputs.map((input) => input.title || input.name).join(", ") || "—"}
        </span>
      ),
    },
    {
      key: "updatedAt",
      header: "Updated",
      cell: (row) => (
        <span className="text-sm text-console-muted">{formatDetailDate(row.updatedAt)}</span>
      ),
      sortable: true,
    },
  ];
  if (canManage || canDeploy) {
    columns.push({
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex justify-end gap-2">
          {canManage && (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDialog({ kind: "delete", blueprint: row })}
              >
                Delete
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDialog({ kind: "edit", blueprint: row })}
              >
                Edit
              </Button>
            </>
          )}
          {canDeploy && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDialog({ kind: "deploy", blueprint: row })}
            >
              Deploy
            </Button>
          )}
        </div>
      ),
    });
  }

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Blueprints"
          description="Describe a set of VMs once, and deploy it as a stack."
          actions={
            tenantId && canManage ? (
              <Button
                type="button"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setDialog({ kind: "create" })}
                className="shrink-0"
              >
                Create blueprint
              </Button>
            ) : null
          }
        />

        {tenantId && hasPublished && <OfferedBlueprints tenantId={tenantId} />}
        {hasPublished && (
          <h2 className="mb-3 text-lg font-semibold text-content">Blueprints of this tenant</h2>
        )}
        <DataRegion>
          {!tenantId ? (
            <p className="py-6 text-sm text-console-muted">Select a tenant to view blueprints.</p>
          ) : loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="blueprints" message={loadError} onRetry={load} />
          ) : (
            <Table
              itemLabel="blueprints"
              columns={columns}
              data={blueprints}
              emptyMessage="No blueprints yet."
            />
          )}
        </DataRegion>

        {tenantId && (dialog?.kind === "create" || dialog?.kind === "edit") && (
          <BlueprintFormModal
            onClose={() => setDialog(null)}
            onSaved={() => void load()}
            tenantId={tenantId}
            blueprint={dialog.kind === "edit" ? dialog.blueprint : undefined}
          />
        )}
        {tenantId && dialog?.kind === "delete" && (
          <DeleteBlueprintModal
            onClose={() => setDialog(null)}
            onDeleted={() => void load()}
            tenantId={tenantId}
            blueprint={dialog.blueprint}
          />
        )}
        {tenantId && dialog?.kind === "deploy" && (
          <DeployBlueprintModal
            onClose={() => setDialog(null)}
            tenantId={tenantId}
            blueprint={dialog.blueprint}
          />
        )}
      </div>
    </div>
  );
}
