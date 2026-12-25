"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import type { DatacenterNetworkApi } from "@/lib/api/networking";
import { parseCidr } from "@/lib/cidr";
import { useLoaded } from "@/lib/use-loaded";
import type { PublicIpPool } from "@/types/networking";

function CreateDialog({
  api,
  onClose,
  onDone,
}: {
  api: DatacenterNetworkApi;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [cidr, setCidr] = useState("");
  const [description, setDescription] = useState("");
  return (
    <ActionDialog
      title="Add public IP pool"
      submitLabel="Add pool"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        if (!parseCidr(cidr)) return "Enter an IPv4 range such as 203.0.113.0/24.";
        await api.createPublicIpPool({
          name: name.trim(),
          cidr: cidr.trim(),
          description: description.trim() || undefined,
        });
        await onDone();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="public" />
      <TextField
        label="IPv4 range"
        value={cidr}
        onChange={setCidr}
        placeholder="203.0.113.0/24"
        helperText="Addresses that are routed to this datacenter and used by nothing else."
      />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
    </ActionDialog>
  );
}

export function PublicIpPoolsTab({ api }: { api: DatacenterNetworkApi }) {
  const pools = useLoaded(api.publicIpPools);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<PublicIpPool | null>(null);

  return (
    <>
      <TableIntro
        text="Public addresses that tenants can take as floating IPs."
        action={
          <Button onClick={() => setCreating(true)} leftIcon={<Plus size={16} />}>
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
          {
            key: "allocatedIps",
            header: "In use",
            cell: (row) => `${row.allocatedIps} of ${row.totalIps}`,
          },
          { key: "description", header: "Description", cell: (row) => row.description || "—" },
        ]}
        actions={(row) => [{ label: "Delete", variant: "danger", onClick: () => setDeleting(row) }]}
      />
      {creating && (
        <CreateDialog api={api} onClose={() => setCreating(false)} onDone={pools.reload} />
      )}
      {deleting && (
        <ActionDialog
          title={`Delete ${deleting.name}?`}
          submitLabel="Delete pool"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await api.deletePublicIpPool(deleting.id);
            await pools.reload();
          }}
        >
          <p className="text-sm text-content">
            Tenants can no longer take addresses from {deleting.cidr}. A pool with addresses in use
            cannot be deleted.
          </p>
        </ActionDialog>
      )}
    </>
  );
}
