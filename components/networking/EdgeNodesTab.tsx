"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import type { DatacenterNetworkApi } from "@/lib/api/networking";
import { edgeFormOf, edgeNodeFromForm, type EdgeForm } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
import type { EdgeNode } from "@/types/networking";

function EdgeNodeDialog({
  api,
  node,
  onClose,
  onDone,
}: {
  api: DatacenterNetworkApi;
  node?: EdgeNode;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [form, setForm] = useState(() => edgeFormOf(node));
  const field = (key: keyof EdgeForm) => ({
    value: form[key],
    onChange: (value: string) => setForm((previous) => ({ ...previous, [key]: value })),
  });

  return (
    <ActionDialog
      title={node ? `Edit ${node.name}` : "Add edge node"}
      submitLabel={node ? "Save" : "Add edge node"}
      size="lg"
      onClose={onClose}
      onSubmit={async () => {
        const input = edgeNodeFromForm(form, node);
        if (typeof input === "string") return input;
        await (node ? api.updateEdgeNode(node.id, input) : api.createEdgeNode(input));
        await onDone();
      }}
    >
      <p className="text-sm text-console-muted">
        An edge node is a VM on the hypervisor that runs the Muxon edge agent. Install the agent
        first, then enter where it runs.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" {...field("name")} placeholder="edge-1" />
        <TextField label="Host" {...field("host")} placeholder="10.0.0.20" />
        <TextField
          label="Agent address"
          {...field("managementEndpoint")}
          placeholder="10.0.0.20:7443"
        />
        <TextField
          label="Agent identity"
          {...field("agentIdentity")}
          helperText="The name in the agent's certificate"
        />
        <TextField label="Hypervisor node" {...field("providerNode")} placeholder="pve1" />
        <TextField label="VM ID on the hypervisor" {...field("providerVmId")} placeholder="900" />
        <TextField label="Public bridge" {...field("publicBridge")} placeholder="vmbr0" />
        <SelectField
          label="How subnets are attached"
          {...field("attachmentMode")}
          options={[
            { value: "SDN_VNET", label: "Proxmox SDN network" },
            { value: "VLAN_TRUNK", label: "VLAN trunk" },
            { value: "TAGGED_NIC", label: "One network card per VLAN" },
          ]}
        />
        <TextField label="Most network cards" {...field("maxNics")} />
        <TextField label="Most subnets" {...field("maxSubnets")} />
        <SelectField
          label="Public addresses are"
          {...field("advertisementMode")}
          options={[
            { value: "ON_LINK", label: "In the network of the public bridge" },
            { value: "STATIC_ROUTE", label: "Routed to this node by your router" },
          ]}
        />
        <TextField
          label={
            form.advertisementMode === "STATIC_ROUTE"
              ? "Upstream router"
              : "Upstream router (optional)"
          }
          {...field("upstreamNextHop")}
          placeholder="203.0.113.1"
        />
        <TextField
          label="Network of the public bridge (optional)"
          {...field("upstreamOnLinkCidr")}
          placeholder="192.168.0.0/24"
          helperText="Machines in this network are answered directly, not through the router"
        />
        <TextField
          label="Outbound address (optional)"
          {...field("outboundAddress")}
          placeholder="203.0.113.5"
          helperText="A free address that VMs without a public IP share to reach external networks. No tenant gets it."
        />
      </div>
    </ActionDialog>
  );
}

export function EdgeNodesTab({ api }: { api: DatacenterNetworkApi }) {
  const nodes = useLoaded(api.edgeNodes);
  // A new node becomes active by itself, once Core has reached its agent.
  usePoll(nodes.reload, nodes.data?.some((node) => node.status === "INACTIVE") ?? false);
  const [editing, setEditing] = useState<EdgeNode | "new" | null>(null);
  const [deactivating, setDeactivating] = useState<EdgeNode | null>(null);

  return (
    <>
      <TableIntro
        text="The edge node carries traffic between tenant networks and the internet. Gateways, floating IPs and load balancers need one that is active."
        action={
          <Button onClick={() => setEditing("new")} leftIcon={<Plus size={16} />}>
            Add edge node
          </Button>
        }
      />
      <ResourceTable
        what="edge nodes"
        filterPlaceholder="Search by name or host"
        loaded={nodes}
        emptyMessage="No edge nodes yet"
        columns={[
          {
            key: "name",
            header: "Name",
            sortable: true,
            cell: (row) => <span className="font-medium">{row.name}</span>,
          },
          { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
          { key: "host", header: "Host", cell: (row) => row.host },
          {
            key: "capabilities",
            header: "Agent address",
            cell: (row) => String(row.capabilities?.managementEndpoint ?? "—"),
          },
        ]}
        actions={(row) => [
          { label: "Edit", onClick: () => setEditing(row) },
          ...(row.status !== "INACTIVE"
            ? [
                {
                  label: "Deactivate",
                  variant: "danger" as const,
                  onClick: () => setDeactivating(row),
                },
              ]
            : []),
        ]}
      />
      {editing && (
        <EdgeNodeDialog
          api={api}
          node={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onDone={nodes.reload}
        />
      )}
      {deactivating && (
        <ActionDialog
          title={`Deactivate ${deactivating.name}?`}
          submitLabel="Deactivate"
          danger
          onClose={() => setDeactivating(null)}
          onSubmit={async () => {
            await api.deactivateEdgeNode(deactivating.id);
            await nodes.reload();
          }}
        >
          <p className="text-sm text-content">
            Tenants in this datacenter can no longer change or create gateways, floating IPs and
            load balancers on this node.
          </p>
        </ActionDialog>
      )}
    </>
  );
}
