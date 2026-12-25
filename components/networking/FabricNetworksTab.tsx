"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import type { DatacenterNetworkApi } from "@/lib/api/networking";
import { fabricNetworkFromForm, type FabricForm } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { FabricNetwork } from "@/types/networking";

const ROLES: { value: FabricNetwork["role"]; label: string }[] = [
  { value: "TENANT_OVERLAY", label: "Tenant subnets" },
  { value: "MANAGEMENT", label: "Management" },
  { value: "STORAGE", label: "Storage" },
  { value: "LIVE_MIGRATION", label: "Live migration" },
];

const NEW_NETWORK: FabricForm = {
  name: "",
  role: "TENANT_OVERLAY",
  mode: "BRIDGE_VLAN",
  zoneId: "",
  zoneType: "vlan",
  bridge: "",
  vlanStart: "100",
  vlanEnd: "199",
  mtu: "",
};

function CreateDialog({
  api,
  onClose,
  onDone,
}: {
  api: DatacenterNetworkApi;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [form, setForm] = useState(NEW_NETWORK);
  const set =
    <K extends keyof FabricForm>(key: K) =>
    (value: FabricForm[K]) =>
      setForm((previous) => ({ ...previous, [key]: value }));
  const forTenants = form.role === "TENANT_OVERLAY";

  return (
    <ActionDialog
      title="Add provider network"
      submitLabel="Add provider network"
      onClose={onClose}
      onSubmit={async () => {
        const network = fabricNetworkFromForm(form);
        if (typeof network === "string") return network;
        await api.createFabricNetwork(network);
        await onDone();
      }}
    >
      <TextField label="Name" value={form.name} onChange={set("name")} placeholder="tenants" />
      <SelectField
        label="Used for"
        value={form.role}
        onChange={(role) =>
          setForm({
            ...form,
            role,
            mode: role === "TENANT_OVERLAY" ? NEW_NETWORK.mode : "EXISTING",
          })
        }
        options={ROLES}
      />
      {forTenants && (
        <SelectField
          label="How subnets are made"
          value={form.mode}
          onChange={set("mode")}
          options={[
            { value: "BRIDGE_VLAN", label: "A VLAN on a bridge" },
            { value: "SDN", label: "A Proxmox SDN zone" },
          ]}
        />
      )}
      {form.mode === "SDN" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="SDN zone ID" value={form.zoneId} onChange={set("zoneId")} />
          <SelectField
            label="Zone type"
            value={form.zoneType}
            onChange={set("zoneType")}
            options={[
              { value: "vlan", label: "VLAN" },
              { value: "vxlan", label: "VXLAN" },
              { value: "simple", label: "Simple" },
            ]}
            helperText={
              form.zoneType === "simple"
                ? "Gateways and load balancers do not work in a simple zone."
                : undefined
            }
          />
        </div>
      )}
      <TextField
        label="Bridge on the hypervisor"
        value={form.bridge}
        onChange={set("bridge")}
        placeholder="vmbr0"
      />
      {form.mode === "BRIDGE_VLAN" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="First VLAN" value={form.vlanStart} onChange={set("vlanStart")} />
          <TextField
            label="Last VLAN"
            value={form.vlanEnd}
            onChange={set("vlanEnd")}
            helperText="Each subnet takes one."
          />
        </div>
      )}
      {form.mode !== "EXISTING" && (
        <TextField
          label="MTU (optional)"
          value={form.mtu}
          onChange={set("mtu")}
          placeholder="1500"
        />
      )}
    </ActionDialog>
  );
}

export function FabricNetworksTab({ api }: { api: DatacenterNetworkApi }) {
  const networks = useLoaded(api.fabricNetworks);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<FabricNetwork | null>(null);

  return (
    <>
      <TableIntro
        text="Networks of the hypervisor. Tenants can only create subnets in a datacenter that has one for tenant subnets."
        action={
          <Button onClick={() => setCreating(true)} leftIcon={<Plus size={16} />}>
            Add provider network
          </Button>
        }
      />
      <ResourceTable
        what="provider networks"
        filterPlaceholder="Search by name, type or hypervisor network"
        loaded={networks}
        emptyMessage="No provider networks yet"
        columns={[
          {
            key: "name",
            header: "Name",
            sortable: true,
            cell: (row) => <span className="font-medium">{row.name}</span>,
          },
          { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
          {
            key: "role",
            header: "Used for",
            cell: (row) => ROLES.find((role) => role.value === row.role)?.label ?? row.role,
          },
          { key: "type", header: "Type", cell: (row) => row.type },
          { key: "externalId", header: "On the hypervisor", cell: (row) => row.externalId || "—" },
        ]}
        actions={(row) => [{ label: "Remove", variant: "danger", onClick: () => setDeleting(row) }]}
      />
      {creating && (
        <CreateDialog api={api} onClose={() => setCreating(false)} onDone={networks.reload} />
      )}
      {deleting && (
        <ActionDialog
          title={`Remove ${deleting.name}?`}
          submitLabel="Remove"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await api.deleteFabricNetwork(deleting.id);
            await networks.reload();
          }}
        >
          <p className="text-sm text-content">
            Muxon stops using this network. The hypervisor keeps it.
          </p>
        </ActionDialog>
      )}
    </>
  );
}
