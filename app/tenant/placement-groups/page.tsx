"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { GroupModal } from "@/components/placement/GroupModal";
import { GroupStateBadge } from "@/components/placement/GroupStateBadge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { apiGet } from "@/lib/api";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import {
  deletePlacementGroup,
  describeGroupRule,
  fetchPlacementGroups,
  type PlacementGroup,
} from "@/lib/placement";
import type { QuotaGrant } from "@/lib/quotas";
import { useLoaded } from "@/lib/use-loaded";
import { useTenantId } from "@/lib/use-tenant-id";

type Row = PlacementGroup & { datacenterId: string; datacenterName: string };

async function fetchAll(tenantId: string) {
  const { items } = await apiGet<{ items?: QuotaGrant[] }>(
    `/api/v1/tenants/${tenantId}/datacenters?perPage=100`
  );
  const datacenters = (items ?? [])
    .filter(({ access }) => access !== false)
    .map(({ datacenterId, datacenter, placementGroupsAvailable }) => {
      const id = datacenterId ?? datacenter?.id ?? "";
      return {
        id,
        name: datacenter?.name ?? id,
        isLargeEnough: placementGroupsAvailable !== false,
      };
    });
  const groups = await Promise.all(
    datacenters.map(async ({ id, name }) =>
      (await fetchPlacementGroups(tenantId, id)).map((group) => ({
        ...group,
        datacenterId: id,
        datacenterName: name,
      }))
    )
  );
  return {
    datacenters: datacenters.filter(({ isLargeEnough }) => isLargeEnough),
    hasDatacenter: datacenters.length > 0,
    groups: groups.flat(),
  };
}

export default function PlacementGroupsPage() {
  const { tenantId } = useTenantId();
  const { can } = useCapabilities();
  const load = useCallback(() => fetchAll(tenantId!), [tenantId]);
  const { data, error, reload } = useLoaded(tenantId ? load : null);
  const [editing, setEditing] = useState<{ group: Row | null } | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const isEditor = can("placement", "manageGroups");

  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Group",
      sortable: true,
      cell: (row) => (
        <>
          <span className="block font-medium text-content">{row.name}</span>
          {row.stack && (
            <span className="block text-sm text-console-muted">
              Deleted with the stack {row.stack.name}
            </span>
          )}
        </>
      ),
    },
    {
      key: "datacenterName",
      header: "Datacenter",
      sortable: true,
      cell: (row) => row.datacenterName,
    },
    { key: "rule", header: "Rule", cell: (row) => describeGroupRule(row.rule, row.strength) },
    { key: "state", header: "State", cell: (row) => <GroupStateBadge state={row.state} /> },
    {
      key: "vms",
      header: "VMs",
      cell: (row) =>
        row.vms.length === 0
          ? "None"
          : row.vms.map((vm) => (
              <Link
                key={vm.id}
                href={`/tenant/vms/${vm.id}`}
                className="block text-accent-ink hover:underline"
              >
                {vm.name}
              </Link>
            )),
    },
    ...(isEditor
      ? [
          {
            key: "actions",
            header: "",
            cell: (row: Row) => (
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Edit ${row.name}`}
                  onClick={() => setEditing({ group: row })}
                >
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Delete ${row.name}`}
                  disabled={row.vms.length > 0}
                  title={row.vms.length > 0 ? "Take its VMs out of the group first." : undefined}
                  onClick={() => setDeleting(row)}
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Placement groups"
          description="Keep VMs on different servers, so that one failed server does not stop them all, or keep them on one. Put a VM into a group when you create it or on its page."
          actions={
            isEditor && (
              <Button
                leftIcon={<Plus size={16} />}
                disabled={!data?.datacenters.length}
                onClick={() => setEditing({ group: null })}
              >
                New group
              </Button>
            )
          }
        />
        {data?.hasDatacenter && data.datacenters.length === 0 && (
          <p role="status" className="mb-4 text-sm text-content-secondary">
            New placement groups need a datacenter with at least three servers, so that they still
            work while one is down.
          </p>
        )}
        <DataRegion>
          {data ? (
            <Table
              itemLabel="placement groups"
              columns={columns}
              data={data.groups}
              getRowId={(row: Row) => row.id}
              emptyMessage="No placement group yet. VMs are spread over the servers by load."
            />
          ) : error ? (
            <LoadError
              what="the placement groups"
              message={describeError(error)}
              onRetry={reload}
            />
          ) : (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          )}
        </DataRegion>
      </div>
      {editing && data && tenantId && (
        <GroupModal
          tenantId={tenantId}
          datacenters={data.datacenters}
          group={editing.group}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
      {deleting && tenantId && (
        <ActionDialog
          title={`Delete ${deleting.name}?`}
          submitLabel="Delete"
          danger
          onSubmit={async () => {
            await deletePlacementGroup(tenantId, deleting.datacenterId, deleting.id);
            await reload();
          }}
          onClose={() => setDeleting(null)}
        >
          <p className="text-sm text-content">New VMs can no longer join it.</p>
        </ActionDialog>
      )}
    </div>
  );
}
