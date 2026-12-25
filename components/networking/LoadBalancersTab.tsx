"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import type { VpcNetwork } from "@/components/networking/useVpcNetwork";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { Modal } from "@/components/ui/molecules/modal";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { useCapabilities } from "@/lib/capabilities-context";
import { isHostIn } from "@/lib/cidr";
import { parsePort } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type {
  LoadBalancer,
  LoadBalancerListener,
  LoadBalancerScheme,
  LoadBalancerTarget,
} from "@/types/networking";

const PORT_ERROR = "A port is a number from 1 to 65535.";

function CreateDialog({ net, onClose }: { net: VpcNetwork; onClose: () => void }) {
  const [name, setName] = useState("");
  const [scheme, setScheme] = useState<LoadBalancerScheme>("INTERNET_FACING");
  const [subnetId, setSubnetId] = useState("");
  const [floatingIpId, setFloatingIpId] = useState("");
  const isPublic = scheme === "INTERNET_FACING";
  const subnets = (net.subnets.data ?? []).filter((subnet) => subnet.status !== "DELETING");
  const ips = net.freeFloatingIps(subnetId);

  return (
    <ActionDialog
      title="Create load balancer"
      submitLabel="Create load balancer"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        if (!subnetId) return "Select a subnet.";
        if (isPublic && !floatingIpId) return "Select a floating IP.";
        await net.api.createLoadBalancer({
          name: name.trim(),
          subnetId,
          scheme,
          ...(isPublic ? { floatingIpId } : {}),
        });
        await net.loadBalancers.reload();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="web" />
      <SelectField
        label="Reachable from"
        value={scheme}
        onChange={setScheme}
        options={[
          { value: "INTERNET_FACING", label: "The internet" },
          { value: "INTERNAL", label: "Inside the VPC" },
        ]}
        helperText={
          isPublic
            ? undefined
            : "The network edge does not serve these yet, so the load balancer stays pending."
        }
      />
      <SelectField
        label="Subnet"
        value={subnetId}
        onChange={(next) => {
          setSubnetId(next);
          setFloatingIpId("");
        }}
        placeholder={subnets.length === 0 ? "This VPC has no subnet" : "Select a subnet"}
        options={subnets.map((subnet) => ({
          value: subnet.id,
          label: `${subnet.name} (${net.datacenterName(subnet.datacenterId)})`,
        }))}
      />
      {isPublic && (
        <SelectField
          label="Floating IP"
          value={floatingIpId}
          onChange={setFloatingIpId}
          disabled={!subnetId}
          placeholder={
            subnetId && ips.length === 0 ? "No free floating IP in this datacenter" : "Select an IP"
          }
          options={ips.map((ip) => ({ value: ip.id, label: ip.ipAddress }))}
        />
      )}
    </ActionDialog>
  );
}

function AddListenerDialog({ net, balancer, onClose, onDone }: DetailDialogProps) {
  const [protocol, setProtocol] = useState<LoadBalancerListener["protocol"]>("TCP");
  const [port, setPort] = useState("");
  const [targetPort, setTargetPort] = useState("");
  return (
    <ActionDialog
      title={`Add listener to ${balancer.name}`}
      submitLabel="Add listener"
      onClose={onClose}
      onSubmit={async () => {
        const listen = parsePort(port);
        // Most services use the same port on both sides.
        const target = targetPort.trim() ? parsePort(targetPort) : listen;
        if (!listen || !target) return PORT_ERROR;
        await net.api.createListener(balancer.id, { protocol, port: listen, targetPort: target });
        await onDone();
      }}
    >
      <SelectField
        label="Protocol"
        value={protocol}
        onChange={setProtocol}
        options={[
          { value: "TCP", label: "TCP" },
          { value: "UDP", label: "UDP" },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Port" value={port} onChange={setPort} placeholder="443" />
        <TextField
          label="Port on the VMs"
          value={targetPort}
          onChange={setTargetPort}
          placeholder="Same port"
        />
      </div>
    </ActionDialog>
  );
}

function AddTargetDialog({ net, balancer, onClose, onDone }: DetailDialogProps) {
  const [kind, setKind] = useState<"vm" | "ip">("vm");
  const [vmId, setVmId] = useState("");
  const [address, setAddress] = useState("");
  const [port, setPort] = useState("");
  const [weight, setWeight] = useState("1");

  return (
    <ActionDialog
      title={`Add target to ${balancer.name}`}
      submitLabel="Add target"
      onClose={onClose}
      onSubmit={async () => {
        const targetPort = parsePort(port);
        const share = Number(weight);
        if (kind === "vm" && !vmId) return "Select a VM.";
        if (
          kind === "ip" &&
          !(net.subnets.data ?? []).some((subnet) => isHostIn(address, subnet.cidr))
        ) {
          return "Enter an address in a subnet of this VPC.";
        }
        if (!targetPort) return PORT_ERROR;
        if (!Number.isInteger(share) || share < 1 || share > 1000) {
          return "The weight is a number from 1 to 1000.";
        }
        await net.api.createTarget(balancer.id, {
          ...(kind === "vm" ? { vmId } : { ipAddress: address.trim() }),
          port: targetPort,
          weight: share,
        });
        await onDone();
      }}
    >
      <SelectField
        label="Target"
        value={kind}
        onChange={setKind}
        options={[
          { value: "vm", label: "A VM in this VPC" },
          { value: "ip", label: "An IP address in this VPC" },
        ]}
      />
      {kind === "vm" ? (
        <SelectField
          label="VM"
          value={vmId}
          onChange={setVmId}
          placeholder={net.vpcVms.length === 0 ? "This VPC has no VMs" : "Select a VM"}
          options={net.vpcVms.map((vm) => ({ value: vm.id, label: vm.name }))}
        />
      ) : (
        <TextField label="IP address" value={address} onChange={setAddress} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Port" value={port} onChange={setPort} placeholder="443" />
        <TextField
          label="Weight"
          value={weight}
          onChange={setWeight}
          helperText="A higher weight gets more traffic."
        />
      </div>
    </ActionDialog>
  );
}

interface DetailDialogProps {
  net: VpcNetwork;
  balancer: LoadBalancer;
  onClose: () => void;
  onDone: () => Promise<void>;
}

/** Where a load balancer listens, and which VMs it hands the traffic to. */
function DetailDialog({ net, balancer, onClose }: Omit<DetailDialogProps, "onDone">) {
  const { can } = useCapabilities();
  const { api } = net;
  const listeners = useLoaded(useCallback(() => api.listeners(balancer.id), [api, balancer.id]));
  const targets = useLoaded(useCallback(() => api.targets(balancer.id), [api, balancer.id]));
  const [adding, setAdding] = useState<"listener" | "target" | null>(null);
  const [deleting, setDeleting] = useState<{ kind: "listener" | "target"; id: string } | null>(
    null
  );
  const canEdit = can("network", "editContents");
  const addButton = (kind: "listener" | "target") =>
    canEdit && (
      <Button size="sm" onClick={() => setAdding(kind)} leftIcon={<Plus size={16} />}>
        Add {kind}
      </Button>
    );
  const deleteAction = (kind: "listener" | "target") => (row: { id: string }) =>
    canEdit
      ? [
          {
            label: "Delete",
            variant: "danger" as const,
            onClick: () => setDeleting({ kind, id: row.id }),
          },
        ]
      : [];
  const targetName = (target: LoadBalancerTarget) =>
    target.vmId
      ? (net.vpcVms.find((vm) => vm.id === target.vmId)?.name ?? "Deleted VM")
      : target.ipAddress;

  // One dialog at a time: adding and deleting come back here when closed.
  if (adding) {
    const Dialog = adding === "listener" ? AddListenerDialog : AddTargetDialog;
    return (
      <Dialog
        net={net}
        balancer={balancer}
        onClose={() => setAdding(null)}
        onDone={(adding === "listener" ? listeners : targets).reload}
      />
    );
  }
  if (deleting) {
    return (
      <ActionDialog
        title={`Delete ${deleting.kind}?`}
        submitLabel={`Delete ${deleting.kind}`}
        danger
        onClose={() => setDeleting(null)}
        onSubmit={async () => {
          if (deleting.kind === "listener") {
            await api.deleteListener(balancer.id, deleting.id);
            await listeners.reload();
          } else {
            await api.deleteTarget(balancer.id, deleting.id);
            await targets.reload();
          }
        }}
      >
        <p className="text-sm text-content">
          {deleting.kind === "listener"
            ? "The load balancer stops accepting traffic on this port."
            : "The load balancer stops sending traffic to this target."}
        </p>
      </ActionDialog>
    );
  }
  return (
    <Modal isOpen onClose={onClose} title={balancer.name} size="full">
      <section aria-label="Listeners" className="mb-6">
        <TableIntro
          text="Listeners: the ports that accept traffic."
          action={addButton("listener")}
        />
        <ResourceTable
          what="listeners"
          filterPlaceholder="Search by protocol or port"
          loaded={listeners}
          emptyMessage="No listeners yet"
          labelOf={(row) => `port ${row.port}`}
          columns={[
            { key: "protocol", header: "Protocol", cell: (row) => row.protocol },
            { key: "port", header: "Port", cell: (row) => row.port },
            { key: "targetPort", header: "Port on the VMs", cell: (row) => row.targetPort },
          ]}
          actions={deleteAction("listener")}
        />
      </section>
      <section aria-label="Targets">
        <TableIntro text="Targets: the VMs that get the traffic." action={addButton("target")} />
        <ResourceTable
          what="targets"
          filterPlaceholder="Search by port or IP address"
          loaded={targets}
          emptyMessage="No targets yet"
          labelOf={(row) => `${targetName(row)}`}
          columns={[
            { key: "vmId", header: "Target", cell: targetName },
            { key: "port", header: "Port", cell: (row) => row.port },
            { key: "weight", header: "Weight", cell: (row) => row.weight },
            { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
          ]}
          actions={deleteAction("target")}
        />
      </section>
    </Modal>
  );
}

export function LoadBalancersTab({ net }: { net: VpcNetwork }) {
  const { can } = useCapabilities();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<LoadBalancer | null>(null);
  const [deleting, setDeleting] = useState<LoadBalancer | null>(null);
  const canEdit = can("network", "editContents");

  return (
    <>
      <TableIntro
        text="A load balancer spreads traffic over several VMs."
        action={
          canEdit && (
            <Button onClick={() => setCreating(true)} leftIcon={<Plus size={16} />}>
              Create load balancer
            </Button>
          )
        }
      />
      <ResourceTable
        what="load balancers"
        filterPlaceholder="Search by name"
        loaded={net.loadBalancers}
        emptyMessage="No load balancers yet"
        columns={[
          {
            key: "name",
            header: "Name",
            sortable: true,
            cell: (row) => (
              <button
                type="button"
                onClick={() => setOpen(row)}
                className="text-left font-medium text-accent-ink hover:underline"
              >
                {row.name}
              </button>
            ),
          },
          { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
          {
            key: "scheme",
            header: "Reachable from",
            cell: (row) => (row.scheme === "INTERNAL" ? "Inside the VPC" : "The internet"),
          },
          { key: "subnetId", header: "Subnet", cell: (row) => net.subnetName(row.subnetId) },
          {
            key: "floatingIpId",
            header: "Floating IP",
            cell: (row) => net.ipAddress(row.floatingIpId),
          },
        ]}
        actions={(row) => [
          { label: "Listeners and targets", onClick: () => setOpen(row) },
          ...(canEdit
            ? [{ label: "Delete", variant: "danger" as const, onClick: () => setDeleting(row) }]
            : []),
        ]}
      />
      {creating && <CreateDialog net={net} onClose={() => setCreating(false)} />}
      {open && <DetailDialog net={net} balancer={open} onClose={() => setOpen(null)} />}
      {deleting && (
        <ActionDialog
          title={`Delete ${deleting.name}?`}
          submitLabel="Delete load balancer"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await net.api.deleteLoadBalancer(deleting.id);
            await net.loadBalancers.reload();
          }}
        >
          <p className="text-sm text-content">
            Its listeners and targets are removed. The VMs and the floating IP stay.
          </p>
        </ActionDialog>
      )}
    </>
  );
}
