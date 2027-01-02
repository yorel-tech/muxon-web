"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import type { DatacenterNetworkApi } from "@/lib/api/networking";
import {
  NEW_MANAGED_EDGE,
  describeError,
  edgeFormOf,
  edgeNodeFromForm,
  edgeNodeState,
  managedEdgeFromForm,
  type EdgeForm,
  type ManagedEdgeForm,
} from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
import type { EdgeNode, EdgeNodeLocation } from "@/types/networking";

interface DialogProps {
  api: DatacenterNetworkApi;
  onClose: () => void;
  onDone: () => Promise<void>;
}

type UplinkForm = Pick<
  EdgeForm,
  "advertisementMode" | "upstreamNextHop" | "upstreamOnLinkCidr" | "outboundAddress"
>;

/** How the node is connected to the network with the public addresses. */
function UplinkFields({
  form,
  onChange,
  routerHint,
}: {
  form: UplinkForm;
  onChange: (change: Partial<UplinkForm>) => void;
  routerHint?: string;
}) {
  return (
    <>
      <SelectField
        label="Public addresses are"
        value={form.advertisementMode}
        onChange={(advertisementMode) => onChange({ advertisementMode })}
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
        value={form.upstreamNextHop}
        onChange={(upstreamNextHop) => onChange({ upstreamNextHop })}
        placeholder="203.0.113.1"
        helperText={routerHint}
      />
      <TextField
        label="Network of the public bridge (optional)"
        value={form.upstreamOnLinkCidr}
        onChange={(upstreamOnLinkCidr) => onChange({ upstreamOnLinkCidr })}
        placeholder="192.168.0.0/24"
        helperText="Machines in this network are answered directly, not through the router"
      />
      <TextField
        label="Outbound address (optional)"
        value={form.outboundAddress}
        onChange={(outboundAddress) => onChange({ outboundAddress })}
        placeholder="203.0.113.5"
        helperText="A free address that VMs without a public IP share to reach external networks. No tenant gets it."
      />
    </>
  );
}

/** Registers a VM that the administrator has set up, or changes an edge node. */
function EdgeNodeDialog({ api, node, onClose, onDone }: DialogProps & { node?: EdgeNode }) {
  const [form, setForm] = useState(() => edgeFormOf(node));
  const change = (changed: Partial<EdgeForm>) =>
    setForm((previous) => ({ ...previous, ...changed }));
  const field = (key: keyof EdgeForm) => ({
    value: form[key],
    onChange: (value: string) => change({ [key]: value }),
  });

  return (
    <ActionDialog
      title={node ? `Edit ${node.name}` : "Register an existing VM"}
      submitLabel={node ? "Save" : "Register"}
      size="lg"
      onClose={onClose}
      onSubmit={async () => {
        const input = edgeNodeFromForm(form, node);
        if (typeof input === "string") return input;
        await (node ? api.updateEdgeNode(node.id, input) : api.createEdgeNode(input));
        await onDone();
      }}
    >
      {!node?.managed && (
        <p className="text-sm text-console-muted">
          For a VM of your own. Install the Muxon edge agent on it first, then enter where it runs.
          You update this VM yourself.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" {...field("name")} placeholder="edge-1" />
        {!node?.managed && (
          <>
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
            <TextField
              label="VM ID on the hypervisor"
              {...field("providerVmId")}
              placeholder="900"
            />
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
          </>
        )}
        <UplinkFields form={form} onChange={change} />
      </div>
    </ActionDialog>
  );
}

const options = (values: string[] = []) => values.map((value) => ({ value, label: value }));

function nodeOptions(locations: EdgeNodeLocation[] | null) {
  return (locations ?? []).map(({ name, problem }) => ({
    value: name,
    label: problem ? `${name} (not possible)` : name,
  }));
}

/** Why the cluster or the chosen node cannot be used. */
function LocationProblem({ error, location }: { error: unknown; location?: EdgeNodeLocation }) {
  const text = error ? describeError(error) : location?.problem;
  return text ? <p className="text-sm text-error-600">{text}</p> : null;
}

/** Creates the VM of an edge node. */
function CreateDialog({ api, onClose, onDone }: DialogProps) {
  const locations = useLoaded(api.edgeNodeLocations);
  const [form, setForm] = useState(NEW_MANAGED_EDGE);
  const [advanced, setAdvanced] = useState(false);
  const location = locations.data?.find(({ name }) => name === form.node);
  const change = (changed: Partial<ManagedEdgeForm>) =>
    setForm((previous) => ({ ...previous, ...changed }));
  const field = (key: keyof ManagedEdgeForm) => ({
    value: form[key],
    onChange: (value: string) => change({ [key]: value }),
  });

  const choose = (name: string) => {
    const next = locations.data?.find((candidate) => candidate.name === name);
    // Keep what the other node has too, and choose what it has only one of.
    const keep = (value: string, values: string[] = []) =>
      values.includes(value) ? value : values.length === 1 ? values[0] : "";
    change({
      node: name,
      storage: keep(form.storage, next?.storages),
      managementBridge: keep(form.managementBridge, next?.bridges),
      publicBridge: keep(form.publicBridge, next?.bridges),
    });
  };

  return (
    <ActionDialog
      title="Create edge node"
      submitLabel="Create edge node"
      size="lg"
      submitDisabled={!locations.data || Boolean(location?.problem)}
      onClose={onClose}
      onSubmit={async () => {
        const input = managedEdgeFromForm(form);
        if (typeof input === "string") return input;
        await api.createManagedEdgeNode(input);
        await onDone();
      }}
    >
      <p className="text-sm text-console-muted">
        Muxon creates a small VM on the cluster that connects tenant networks to the outside, and
        keeps it up to date with you. This takes a few minutes.
      </p>
      <LocationProblem error={locations.error} location={location} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" {...field("name")} />
        <SelectField
          label="Node"
          value={form.node}
          onChange={choose}
          options={nodeOptions(locations.data)}
          placeholder={locations.loaded ? "Choose a node" : "Loading…"}
        />
        <SelectField
          label="Storage"
          {...field("storage")}
          options={options(location?.storages)}
          placeholder="Choose a storage"
        />
        <SelectField
          label="Management bridge"
          {...field("managementBridge")}
          options={options(location?.bridges)}
          placeholder="Choose a bridge"
          helperText="Muxon reaches the edge VM over it"
        />
        <TextField
          label="Address of the edge VM"
          {...field("managementAddress")}
          placeholder="192.168.1.5/24"
          helperText="A free address outside your public IP pools and DHCP ranges"
        />
        <TextField label="Gateway" {...field("managementGateway")} placeholder="192.168.1.1" />
        <SelectField
          label="Public bridge"
          {...field("publicBridge")}
          options={options(location?.bridges)}
          placeholder="Choose a bridge"
          helperText="The network with the public addresses. It can be the same bridge."
        />
        <UplinkFields
          form={form}
          onChange={change}
          routerHint="Empty means the gateway above, when both use the same bridge"
        />
        {advanced && (
          <>
            <TextField label="Management VLAN (optional)" {...field("managementVlan")} />
            <TextField label="Public VLAN (optional)" {...field("publicVlan")} />
            <TextField
              label="DNS servers (optional)"
              {...field("dnsServers")}
              placeholder="192.168.1.1"
            />
            <TextField label="CPUs" {...field("cpus")} />
            <TextField label="Memory (MB)" {...field("memoryMb")} />
          </>
        )}
      </div>
      {!advanced && (
        <Button variant="secondary" onClick={() => setAdvanced(true)}>
          VLANs, DNS and size
        </Button>
      )}
    </ActionDialog>
  );
}

const INTERRUPTION =
  "Until the new VM has taken over, floating IPs, load balancers, VPN tunnels and traffic between subnets do not work, and open connections break. If the new VM does not work, the old one comes back.";

/** Updates the VM where it is. */
function UpdateDialog({ api, node, onClose, onDone }: DialogProps & { node: EdgeNode }) {
  return (
    <ActionDialog
      title={`Update ${node.name}?`}
      submitLabel="Update"
      onClose={onClose}
      onSubmit={async () => {
        await api.rebuildEdgeNode(node.id);
        await onDone();
      }}
    >
      <p className="text-sm text-content">
        Muxon replaces the VM with a new one from the image of this release. It keeps its addresses.{" "}
        {INTERRUPTION}
      </p>
    </ActionDialog>
  );
}

/** Creates the VM again, also on another node. */
function RecreateDialog({ api, node, onClose, onDone }: DialogProps & { node: EdgeNode }) {
  const locations = useLoaded(api.edgeNodeLocations);
  const [place, setPlace] = useState({
    node: node.deployment?.node ?? "",
    storage: node.deployment?.storage ?? "",
  });
  const location = locations.data?.find(({ name }) => name === place.node);
  return (
    <ActionDialog
      title={`Recreate ${node.name}?`}
      submitLabel="Recreate"
      danger
      submitDisabled={!location || Boolean(location.problem)}
      onClose={onClose}
      onSubmit={async () => {
        if (!location?.storages.includes(place.storage)) return "Choose a storage.";
        await api.rebuildEdgeNode(node.id, place);
        await onDone();
      }}
    >
      <p className="text-sm text-content">
        Muxon creates a new VM with the same addresses and deletes the old one. Choose another node
        when the one of this VM is broken. {INTERRUPTION}
      </p>
      <LocationProblem error={locations.error} location={location} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Node"
          value={place.node}
          onChange={(name) => setPlace({ ...place, node: name })}
          options={nodeOptions(locations.data)}
          placeholder={locations.loaded ? "Choose a node" : "Loading…"}
        />
        <SelectField
          label="Storage"
          value={location?.storages.includes(place.storage) ? place.storage : ""}
          onChange={(storage) => setPlace({ ...place, storage })}
          options={options(location?.storages)}
          placeholder="Choose a storage"
        />
      </div>
    </ActionDialog>
  );
}

function DeactivateDialog({ api, node, onClose, onDone }: DialogProps & { node: EdgeNode }) {
  return (
    <ActionDialog
      title={`Deactivate ${node.name}?`}
      submitLabel="Deactivate"
      danger
      onClose={onClose}
      onSubmit={async () => {
        await api.deactivateEdgeNode(node.id);
        await onDone();
      }}
    >
      <p className="text-sm text-content">
        Tenants in this datacenter can no longer change or create gateways, floating IPs and load
        balancers on this node. What works now goes on working.
      </p>
    </ActionDialog>
  );
}

function DeleteDialog({ api, node, onClose, onDone }: DialogProps & { node: EdgeNode }) {
  const used = node.vpcCount ?? 0;
  return (
    <ActionDialog
      title={`Delete ${node.name}?`}
      submitLabel="Delete"
      danger
      submitDisabled={used > 0}
      onClose={onClose}
      onSubmit={async () => {
        await api.deleteEdgeNode(node.id);
        await onDone();
      }}
    >
      <p className="text-sm text-content">
        {used > 0
          ? `${used === 1 ? "1 VPC uses" : `${used} VPCs use`} this edge node, so it cannot be deleted. Remove their gateways, floating IPs, load balancers, VPN tunnels and outbound access first.`
          : node.managed
            ? "Muxon deletes its VM from the cluster. Tenants cannot use floating IPs or reach external networks until there is another edge node."
            : "Muxon stops using this VM. The VM stays on the hypervisor as it is."}
      </p>
    </ActionDialog>
  );
}

const DIALOGS = {
  edit: EdgeNodeDialog,
  update: UpdateDialog,
  recreate: RecreateDialog,
  deactivate: DeactivateDialog,
  delete: DeleteDialog,
};

function NodeStatus({ node }: { node: EdgeNode }) {
  const { status, label } = edgeNodeState(node);
  const reason = node.deployment?.lastError;
  return (
    <div>
      <ResourceStatus status={status} label={label} />
      {reason && (
        <p className="mt-1 max-w-md whitespace-normal text-xs text-content-secondary">{reason}</p>
      )}
    </div>
  );
}

export function EdgeNodesTab({ api }: { api: DatacenterNetworkApi }) {
  const nodes = useLoaded(api.edgeNodes);
  // A node becomes active by itself, once its VM is there and Core has reached its agent.
  usePoll(nodes.reload, nodes.data?.some((node) => edgeNodeState(node).waiting) ?? false);
  const [adding, setAdding] = useState<"create" | "register" | null>(null);
  const [open, setOpen] = useState<{ dialog: keyof typeof DIALOGS; node: EdgeNode } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const Open = open && DIALOGS[open.dialog];

  async function activate(node: EdgeNode) {
    setFailed(null);
    try {
      await api.activateEdgeNode(node.id);
      await nodes.reload();
    } catch (error) {
      setFailed(describeError(error));
    }
  }

  return (
    <>
      <TableIntro
        text="The edge node carries traffic between tenant networks and the internet. Gateways, floating IPs and load balancers need one that is active."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setAdding("register")}>
              Register an existing VM
            </Button>
            <Button onClick={() => setAdding("create")} leftIcon={<Plus size={16} />}>
              Create edge node
            </Button>
          </div>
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
          { key: "status", header: "Status", cell: (row) => <NodeStatus node={row} /> },
          { key: "host", header: "Address", cell: (row) => row.host },
          {
            key: "managed",
            header: "VM",
            cell: (row) =>
              row.deployment
                ? `${row.deployment.node}${row.deployment.vmId ? ` / ${row.deployment.vmId}` : ""}`
                : "Managed by you",
          },
          {
            key: "deployment",
            header: "Version",
            cell: (row) => (
              <span className="flex items-center gap-2">
                {row.deployment?.imageVersion ?? "—"}
                {row.deployment?.updateAvailable && <Badge>Update available</Badge>}
              </span>
            ),
          },
          {
            key: "networkCardsUsed",
            header: "Network cards",
            cell: (row) => `${row.networkCardsUsed ?? 0} of ${row.networkCardsMax ?? "—"}`,
          },
        ]}
        actions={(row) => {
          if (edgeNodeState(row).busy) return [];
          const action = (label: string, dialog: keyof typeof DIALOGS, danger = false) => ({
            label,
            variant: danger ? ("danger" as const) : undefined,
            onClick: () => setOpen({ dialog, node: row }),
          });
          return [
            action("Edit", "edit"),
            ...(row.deployment?.updateAvailable ? [action("Update", "update")] : []),
            ...(row.managed ? [action("Recreate", "recreate")] : []),
            row.deactivated
              ? { label: "Activate", onClick: () => void activate(row) }
              : action("Deactivate", "deactivate", true),
            action("Delete", "delete", true),
          ];
        }}
      />
      {failed && <p className="mt-2 text-sm text-error-600">{failed}</p>}
      {adding === "create" && (
        <CreateDialog api={api} onClose={() => setAdding(null)} onDone={nodes.reload} />
      )}
      {adding === "register" && (
        <EdgeNodeDialog api={api} onClose={() => setAdding(null)} onDone={nodes.reload} />
      )}
      {Open && (
        <Open api={api} node={open.node} onClose={() => setOpen(null)} onDone={nodes.reload} />
      )}
    </>
  );
}
