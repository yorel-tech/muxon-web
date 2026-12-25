"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import {
  CreateStackDialog,
  DeleteStackDialog,
  EditStackDialog,
} from "@/components/stacks/StackDialogs";
import { Button } from "@/components/ui/atoms/button";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import { fetchTenantDatacenters } from "@/lib/api/networking";
import { fetchStacks } from "@/lib/api/stacks";
import { useCapabilities } from "@/lib/capabilities-context";
import { useLoaded } from "@/lib/use-loaded";
import { useTenantId } from "@/lib/use-tenant-id";
import type { TenantDatacenter } from "@/types/networking";
import type { Stack } from "@/types/stack";

type StackRow = Stack & { datacenter: TenantDatacenter };
type Dialog = { kind: "create" } | { kind: "edit" | "delete"; stack: StackRow };

function Stacks({ tenantId }: { tenantId: string }) {
  const { can } = useCapabilities();
  const datacenters = useLoaded(useCallback(() => fetchTenantDatacenters(tenantId), [tenantId]));
  const stacks = useLoaded(
    useCallback(async () => {
      const all = await fetchTenantDatacenters(tenantId);
      const perDatacenter = await Promise.all(
        all.map(async (datacenter): Promise<StackRow[]> =>
          (await fetchStacks(tenantId, datacenter.id)).map((stack) => ({ ...stack, datacenter }))
        )
      );
      return perDatacenter.flat();
    }, [tenantId])
  );
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const dialogProps = {
    tenantId,
    onClose: () => setDialog(null),
    onDone: () => void stacks.reload(),
  };

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Stacks"
          description="Groups of VMs that belong together, such as the servers of one application."
          actions={
            can("stack", "create") && (
              <Button
                onClick={() => setDialog({ kind: "create" })}
                leftIcon={<Plus size={16} />}
                disabled={!datacenters.data}
              >
                Create stack
              </Button>
            )
          }
        />
        <DataRegion>
          <ResourceTable
            what="stacks"
            filterPlaceholder="Search by name or description"
            loaded={stacks}
            emptyMessage="No stacks yet. Create one to group the VMs of an application."
            columns={[
              {
                key: "name",
                header: "Name",
                sortable: true,
                cell: (row) => (
                  <Link
                    href={`/tenant/stacks/${row.datacenter.id}/${row.id}`}
                    className="font-medium text-content hover:text-accent-ink hover:underline"
                  >
                    {row.name}
                  </Link>
                ),
              },
              { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
              {
                key: "datacenter",
                header: "Datacenter",
                sortable: true,
                sortValue: (row) => row.datacenter.name,
                cell: (row) => row.datacenter.name,
              },
              { key: "description", header: "Description", cell: (row) => row.description || "—" },
              {
                key: "createdAt",
                header: "Created",
                sortable: true,
                cell: (row) => formatDetailDate(row.createdAt),
              },
            ]}
            actions={(stack) => [
              ...(can("stack", "update")
                ? [{ label: "Edit", onClick: () => setDialog({ kind: "edit", stack }) }]
                : []),
              ...(can("stack", "delete")
                ? [
                    {
                      label: "Delete",
                      variant: "danger" as const,
                      onClick: () => setDialog({ kind: "delete", stack }),
                    },
                  ]
                : []),
            ]}
          />
        </DataRegion>
      </div>
      {dialog?.kind === "create" && (
        <CreateStackDialog {...dialogProps} datacenters={datacenters.data ?? []} />
      )}
      {dialog?.kind === "edit" && (
        <EditStackDialog
          {...dialogProps}
          datacenterId={dialog.stack.datacenter.id}
          stack={dialog.stack}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteStackDialog
          {...dialogProps}
          datacenterId={dialog.stack.datacenter.id}
          stack={dialog.stack}
        />
      )}
    </div>
  );
}

export default function StacksPage() {
  const { tenantId } = useTenantId();
  return tenantId ? <Stacks tenantId={tenantId} /> : null;
}
