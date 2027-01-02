"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import type { DatacenterNetworkApi } from "@/lib/api/networking";
import { describeError, fabricNetworkFromForm, type FabricForm } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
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
  mode: "MANAGED_ZONE",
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
            { value: "MANAGED_ZONE", label: "A new VXLAN zone, created by Muxon" },
            { value: "SDN", label: "A Proxmox SDN zone that exists" },
            { value: "BRIDGE_VLAN", label: "A VLAN on a bridge" },
          ]}
          helperText={
            form.mode === "MANAGED_ZONE"
              ? "Works across all nodes of a Proxmox cluster, without changes to your switches."
              : undefined
          }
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
        helperText={
          form.mode === "MANAGED_ZONE"
            ? "The nodes exchange the traffic over it, so each one needs an IPv4 address there."
            : undefined
        }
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
          label={form.mode === "MANAGED_ZONE" ? "MTU of the bridge (optional)" : "MTU (optional)"}
          value={form.mtu}
          onChange={set("mtu")}
          placeholder="1500"
        />
      )}
    </ActionDialog>
  );
}

const STATES = {
  CREATING: { status: "CREATING", label: "Creating" },
  DELETING: { status: "DELETING", label: "Removing" },
  ERROR: { status: "ERROR", label: "Error" },
  READY: { status: "ACTIVE", label: "Active" },
};

function NetworkStatus({ network }: { network: FabricNetwork }) {
  return (
    <div>
      <ResourceStatus {...(network.state ? STATES[network.state] : { status: network.status })} />
      {network.lastError && (
        <p className="mt-1 max-w-md whitespace-normal text-xs text-content-secondary">
          {network.lastError}
        </p>
      )}
    </div>
  );
}

export function FabricNetworksTab({ api }: { api: DatacenterNetworkApi }) {
  const networks = useLoaded(api.fabricNetworks);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const changing = networks.data?.some(
    (network) => network.state === "CREATING" || network.state === "DELETING"
  );
  usePoll(networks.reload, changing ?? false);
  const [deleting, setDeleting] = useState<FabricNetwork | null>(null);

  async function tryAgain(network: FabricNetwork) {
    setFailed(null);
    try {
      await api.provisionFabricNetwork(network.id);
      await networks.reload();
    } catch (error) {
      setFailed(describeError(error));
    }
  }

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
          { key: "status", header: "Status", cell: (row) => <NetworkStatus network={row} /> },
          {
            key: "role",
            header: "Used for",
            cell: (row) => ROLES.find((role) => role.value === row.role)?.label ?? row.role,
          },
          { key: "type", header: "Type", cell: (row) => row.type },
          { key: "externalId", header: "On the hypervisor", cell: (row) => row.externalId || "—" },
        ]}
        actions={(row) => [
          ...(row.manageZone && row.lastError && row.state !== "DELETING"
            ? [{ label: "Try again", onClick: () => void tryAgain(row) }]
            : []),
          { label: "Remove", variant: "danger" as const, onClick: () => setDeleting(row) },
        ]}
      />
      {failed && <p className="mt-2 text-sm text-error-600">{failed}</p>}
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
            {deleting.manageZone
              ? "Muxon deletes its zone and its firewall rule from the Proxmox cluster."
              : "Muxon stops using this network. The hypervisor keeps it."}
          </p>
        </ActionDialog>
      )}
    </>
  );
}
