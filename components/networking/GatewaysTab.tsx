"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import type { VpcNetwork } from "@/components/networking/useVpcNetwork";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { useCapabilities } from "@/lib/capabilities-context";

function CreateInternetGatewayDialog({ net, onClose }: { net: VpcNetwork; onClose: () => void }) {
  const [name, setName] = useState("internet");
  return (
    <ActionDialog
      title="Create internet gateway"
      submitLabel="Create internet gateway"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        await net.api.createInternetGateway(name.trim());
        await net.internetGateway.reload();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} />
      <p className="text-sm text-console-muted">
        VMs with a floating IP can then be reached from the internet. Also add a route to 0.0.0.0/0
        through the gateway.
      </p>
    </ActionDialog>
  );
}

function CreateNatGatewayDialog({ net, onClose }: { net: VpcNetwork; onClose: () => void }) {
  const [name, setName] = useState("");
  const [subnetId, setSubnetId] = useState("");
  const [floatingIpId, setFloatingIpId] = useState("");
  const subnets = (net.subnets.data ?? []).filter(
    (subnet) => subnet.public && subnet.status !== "DELETING"
  );
  const ips = net.freeFloatingIps(subnetId);

  return (
    <ActionDialog
      title="Create NAT gateway"
      submitLabel="Create NAT gateway"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        if (!subnetId) return "Select a public subnet.";
        if (!floatingIpId) return "Select a floating IP.";
        await net.api.createNatGateway({ name: name.trim(), subnetId, floatingIpId });
        await net.natGateways.reload();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="nat" />
      <SelectField
        label="Public subnet"
        value={subnetId}
        onChange={(next) => {
          setSubnetId(next);
          setFloatingIpId("");
        }}
        placeholder={subnets.length === 0 ? "This VPC has no public subnet" : "Select a subnet"}
        options={subnets.map((subnet) => ({
          value: subnet.id,
          label: `${subnet.name} (${net.datacenterName(subnet.datacenterId)})`,
        }))}
      />
      <SelectField
        label="Floating IP"
        value={floatingIpId}
        onChange={setFloatingIpId}
        disabled={!subnetId}
        placeholder={
          subnetId && ips.length === 0 ? "No free floating IP in this datacenter" : "Select an IP"
        }
        helperText="Outgoing traffic comes from this address."
        options={ips.map((ip) => ({ value: ip.id, label: ip.ipAddress }))}
      />
    </ActionDialog>
  );
}

type Deleting = { kind: "internet" | "nat"; id: string; name: string };

export function GatewaysTab({ net }: { net: VpcNetwork }) {
  const { can } = useCapabilities();
  const [creating, setCreating] = useState<Deleting["kind"] | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const canEdit = can("network", "editContents");
  const gateway = net.internetGateway;

  return (
    <>
      <section aria-label="Internet gateway" className="mb-8">
        <TableIntro
          text="The internet gateway connects the VPC to the internet. A VPC has one at most."
          action={
            canEdit &&
            !gateway.data && (
              <Button onClick={() => setCreating("internet")} leftIcon={<Plus size={16} />}>
                Create internet gateway
              </Button>
            )
          }
        />
        <ResourceTable
          what="internet gateway"
          filterPlaceholder="Search by name"
          // Null data also stands for "has none", so only an unanswered request counts as loading.
          loaded={{
            ...gateway,
            data: gateway.data ? [gateway.data] : gateway.loaded ? [] : null,
          }}
          emptyMessage={
            net.vpc.data?.outboundAccess
              ? "No internet gateway. Floating IPs and load balancers work without one, because VMs can reach external networks."
              : "No internet gateway, so VMs cannot be reached from the internet"
          }
          columns={[
            {
              key: "name",
              header: "Name",
              cell: (row) => <span className="font-medium">{row.name}</span>,
            },
            { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
          ]}
          actions={(row) =>
            canEdit
              ? [
                  {
                    label: "Delete",
                    variant: "danger",
                    onClick: () => setDeleting({ kind: "internet", ...row }),
                  },
                ]
              : []
          }
        />
      </section>
      <section aria-label="NAT gateways">
        <TableIntro
          text="A NAT gateway lets VMs without a floating IP reach the internet, but not the other way around."
          action={
            canEdit && (
              <Button onClick={() => setCreating("nat")} leftIcon={<Plus size={16} />}>
                Create NAT gateway
              </Button>
            )
          }
        />
        <ResourceTable
          what="NAT gateways"
          filterPlaceholder="Search by name"
          loaded={net.natGateways}
          emptyMessage="No NAT gateways yet"
          columns={[
            {
              key: "name",
              header: "Name",
              cell: (row) => <span className="font-medium">{row.name}</span>,
            },
            { key: "status", header: "Status", cell: (row) => <ResourceStatus {...row} /> },
            { key: "subnetId", header: "Subnet", cell: (row) => net.subnetName(row.subnetId) },
            {
              key: "floatingIpId",
              header: "Floating IP",
              cell: (row) => net.ipAddress(row.floatingIpId),
            },
          ]}
          actions={(row) =>
            canEdit
              ? [
                  {
                    label: "Delete",
                    variant: "danger",
                    onClick: () => setDeleting({ kind: "nat", ...row }),
                  },
                ]
              : []
          }
        />
      </section>
      {creating === "internet" && (
        <CreateInternetGatewayDialog net={net} onClose={() => setCreating(null)} />
      )}
      {creating === "nat" && <CreateNatGatewayDialog net={net} onClose={() => setCreating(null)} />}
      {deleting && (
        <ActionDialog
          title={`Delete ${deleting.name}?`}
          submitLabel="Delete gateway"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            if (deleting.kind === "internet") {
              await net.api.deleteInternetGateway();
              await gateway.reload();
            } else {
              await net.api.deleteNatGateway(deleting.id);
              await net.natGateways.reload();
            }
          }}
        >
          <p className="text-sm text-content">
            {deleting.kind === "internet"
              ? "Floating IPs in this VPC can no longer be reached from the internet."
              : "VMs that use this gateway lose their way to the internet. Its floating IP stays yours."}
          </p>
        </ActionDialog>
      )}
    </>
  );
}
