"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { AssignAddressesDialog } from "@/components/networking/AssignAddressesDialog";
import { RemoveAssignmentDialog } from "@/components/networking/RemoveAssignmentDialog";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { fetchAllPages, type DatacenterNetworkApi } from "@/lib/api/networking";
import { countAddresses, describeRange, poolLimits, toPoolInput } from "@/lib/public-addresses";
import { useLoaded } from "@/lib/use-loaded";
import type { PublicIpAssignment, PublicIpPool } from "@/types/networking";

const fetchTenants = () => fetchAllPages<{ id: string; name: string }>("/api/v1/tenants");

function PoolDialog({
  api,
  pool,
  onClose,
  onDone,
}: {
  api: DatacenterNetworkApi;
  pool: PublicIpPool | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: pool?.name ?? "",
    cidr: pool?.cidr ?? "",
    description: pool?.description ?? "",
    firstAddress: pool?.firstAddress ?? "",
    lastAddress: pool?.lastAddress ?? "",
  });
  const set = (values: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...values }));
  return (
    <ActionDialog
      title={pool ? `Edit ${pool.name}` : "Add public IP pool"}
      submitLabel={pool ? "Save" : "Add pool"}
      onClose={onClose}
      onSubmit={async () => {
        const input = toPoolInput(form);
        if (typeof input === "string") return input;
        await (pool ? api.updatePublicIpPool(pool.id, input) : api.createPublicIpPool(input));
        await onDone();
      }}
    >
      <TextField
        label="Name"
        value={form.name}
        onChange={(name) => set({ name })}
        placeholder="public"
      />
      <TextField
        label="IPv4 range"
        value={form.cidr}
        onChange={(cidr) => set({ cidr })}
        placeholder="203.0.113.0/24"
        disabled={pool !== null}
        helperText="Addresses that are routed to this datacenter and used by nothing else."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="First address (optional)"
          value={form.firstAddress}
          onChange={(firstAddress) => set({ firstAddress })}
        />
        <TextField
          label="Last address (optional)"
          value={form.lastAddress}
          onChange={(lastAddress) => set({ lastAddress })}
        />
      </div>
      <p className="text-sm text-console-muted">
        Set these when only a part of the range is for Muxon. Keep the addresses that your router
        gives out by DHCP outside of it.
      </p>
      <TextField
        label="Description (optional)"
        value={form.description}
        onChange={(description) => set({ description })}
      />
    </ActionDialog>
  );
}

type Dialog =
  | { kind: "create" }
  | { kind: "edit" | "delete"; pool: PublicIpPool }
  | { kind: "assign"; pools: PublicIpPool[] }
  | { kind: "remove"; assignment: PublicIpAssignment };

export function PublicIpPoolsTab({ api }: { api: DatacenterNetworkApi }) {
  const pools = useLoaded(api.publicIpPools);
  const assignments = useLoaded(
    useCallback(async () => {
      const all = await api.publicIpPools();
      return (await Promise.all(all.map(({ id }) => api.assignments(id)))).flat();
    }, [api])
  );
  const tenants = useLoaded(fetchTenants);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const rangeOf = (pool: PublicIpPool) => {
    const limits = poolLimits(pool);
    return limits ? describeRange(limits.first, limits.last) : "—";
  };

  return (
    <div className="space-y-8">
      <div>
        <TableIntro
          text="The public addresses that Muxon may give out in this datacenter."
          action={
            <Button onClick={() => setDialog({ kind: "create" })} leftIcon={<Plus size={16} />}>
              Add pool
            </Button>
          }
        />
        <ResourceTable
          what="public IP pools"
          filterPlaceholder="Search by name, IPv4 range or description"
          loaded={pools}
          emptyMessage="No public IP pools yet"
          columns={[
            {
              key: "name",
              header: "Name",
              sortable: true,
              cell: (row) => <span className="font-medium">{row.name}</span>,
            },
            { key: "cidr", header: "IPv4 range", cell: (row) => row.cidr },
            { key: "firstAddress", header: "Given out", cell: rangeOf },
            {
              key: "allocatedIps",
              header: "In use",
              cell: (row) => `${row.allocatedIps} of ${row.totalIps}`,
            },
            { key: "description", header: "Description", cell: (row) => row.description || "—" },
          ]}
          actions={(pool) => [
            {
              label: "Assign to a tenant",
              onClick: () => setDialog({ kind: "assign", pools: [pool] }),
            },
            { label: "Edit", onClick: () => setDialog({ kind: "edit", pool }) },
            {
              label: "Delete",
              variant: "danger",
              onClick: () => setDialog({ kind: "delete", pool }),
            },
          ]}
        />
      </div>
      <div>
        <TableIntro
          text="Which tenant may use which address. A tenant gets floating IPs only from its own addresses, and addresses without a tenant stay unused."
          action={
            <Button
              variant="secondary"
              disabled={!pools.data?.length || !tenants.data}
              onClick={() => setDialog({ kind: "assign", pools: pools.data ?? [] })}
              leftIcon={<Plus size={16} />}
            >
              Assign addresses
            </Button>
          }
        />
        <ResourceTable
          what="assigned addresses"
          filterPlaceholder="Search by tenant or address"
          loaded={assignments}
          emptyMessage="No addresses are assigned to a tenant yet"
          labelOf={(row) => describeRange(row.firstAddress, row.lastAddress)}
          columns={[
            {
              key: "tenantName",
              header: "Tenant",
              sortable: true,
              cell: (row) => <span className="font-medium">{row.tenantName}</span>,
            },
            {
              key: "firstAddress",
              header: "Addresses",
              cell: (row) => describeRange(row.firstAddress, row.lastAddress),
            },
            {
              key: "lastAddress",
              header: "Number",
              cell: (row) => countAddresses(row.firstAddress, row.lastAddress),
            },
            {
              key: "poolId",
              header: "Pool",
              cell: (row) => pools.data?.find(({ id }) => id === row.poolId)?.name ?? "—",
            },
          ]}
          actions={(assignment) => [
            {
              label: "Take back",
              variant: "danger",
              onClick: () => setDialog({ kind: "remove", assignment }),
            },
          ]}
        />
      </div>
      {(dialog?.kind === "create" || dialog?.kind === "edit") && (
        <PoolDialog
          api={api}
          pool={dialog.kind === "edit" ? dialog.pool : null}
          onClose={close}
          onDone={pools.reload}
        />
      )}
      {dialog?.kind === "assign" && (
        <AssignAddressesDialog
          pools={dialog.pools}
          tenants={tenants.data ?? []}
          onClose={close}
          onDone={assignments.reload}
        />
      )}
      {dialog?.kind === "remove" && (
        <RemoveAssignmentDialog
          assignment={dialog.assignment}
          onClose={close}
          onDone={assignments.reload}
        />
      )}
      {dialog?.kind === "delete" && (
        <ActionDialog
          title={`Delete ${dialog.pool.name}?`}
          submitLabel="Delete pool"
          danger
          onClose={close}
          onSubmit={async () => {
            await api.deletePublicIpPool(dialog.pool.id);
            await pools.reload();
          }}
        >
          <p className="text-sm text-content">
            Muxon no longer gives out addresses from {dialog.pool.cidr}. A pool with floating IPs or
            with addresses that are assigned to a tenant cannot be deleted.
          </p>
        </ActionDialog>
      )}
    </div>
  );
}
