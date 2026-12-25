"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DeleteVpcDialog, VpcFormDialog } from "@/components/networking/VpcDialogs";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import { fetchVpcs } from "@/lib/api/networking";
import { useCapabilities } from "@/lib/capabilities-context";
import { useLoaded } from "@/lib/use-loaded";
import { useTenantId } from "@/lib/use-tenant-id";
import type { Vpc } from "@/types/networking";

type Dialog = { kind: "create" } | { kind: "edit" | "delete"; vpc: Vpc };

export default function VpcsPage() {
  const { tenantId } = useTenantId();
  const { can } = useCapabilities();
  const load = useCallback(() => fetchVpcs(tenantId!), [tenantId]);
  const vpcs = useLoaded(tenantId ? load : null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const dialogProps = {
    tenantId: tenantId ?? "",
    onClose: () => setDialog(null),
    onDone: () => void vpcs.reload(),
  };

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="VPCs"
          description="Private networks of your tenant. Each holds subnets, routes, security groups and gateways."
          actions={
            can("network", "create") && (
              <Button onClick={() => setDialog({ kind: "create" })} leftIcon={<Plus size={16} />}>
                Create VPC
              </Button>
            )
          }
        />
        <DataRegion>
          <ResourceTable
            what="VPCs"
            filterPlaceholder="Search by name, IPv4 range or description"
            loaded={vpcs}
            emptyMessage="No VPCs yet. Create one to give your VMs a private network."
            columns={[
              {
                key: "name",
                header: "Name",
                sortable: true,
                cell: (row) => (
                  <Link
                    href={`/tenant/vpcs/${row.id}`}
                    className="font-medium text-content hover:text-accent-ink hover:underline"
                  >
                    {row.name}
                  </Link>
                ),
              },
              { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
              { key: "cidr", header: "IPv4 range", sortable: true, cell: (row) => row.cidr },
              { key: "description", header: "Description", cell: (row) => row.description || "—" },
              {
                key: "createdAt",
                header: "Created",
                sortable: true,
                cell: (row) => formatDetailDate(row.createdAt),
              },
            ]}
            actions={(vpc) => [
              ...(can("network", "update")
                ? [{ label: "Edit", onClick: () => setDialog({ kind: "edit", vpc }) }]
                : []),
              ...(can("network", "delete")
                ? [
                    {
                      label: "Delete",
                      variant: "danger" as const,
                      onClick: () => setDialog({ kind: "delete", vpc }),
                    },
                  ]
                : []),
            ]}
          />
        </DataRegion>
      </div>
      {dialog?.kind === "create" && <VpcFormDialog {...dialogProps} />}
      {dialog?.kind === "edit" && <VpcFormDialog {...dialogProps} vpc={dialog.vpc} />}
      {dialog?.kind === "delete" && <DeleteVpcDialog {...dialogProps} vpc={dialog.vpc} />}
    </div>
  );
}
