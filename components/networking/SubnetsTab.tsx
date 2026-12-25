"use client";

import { useCallback, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import type { VpcNetwork } from "@/components/networking/useVpcNetwork";
import { Button } from "@/components/ui/atoms/button";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { LoadingRows, ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import type { Column } from "@/components/ui/organisms/table";
import { fetchStacks } from "@/lib/api/stacks";
import { useCapabilities } from "@/lib/capabilities-context";
import { firstHost, isHostIn, parseIpv4, subnetCidrError, suggestSubnetCidr } from "@/lib/cidr";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { Subnet, SubnetAccess } from "@/types/networking";

function CreateSubnetDialog({ net, onClose }: { net: VpcNetwork; onClose: () => void }) {
  const vpcCidr = net.vpc.data?.cidr ?? "";
  const usedCidrs = (net.subnets.data ?? []).map((subnet) => subnet.cidr);
  const [name, setName] = useState("");
  const [datacenterId, setDatacenterId] = useState(net.datacenters.data?.[0]?.id ?? "");
  const [cidr, setCidr] = useState(() => suggestSubnetCidr(vpcCidr, usedCidrs));
  const [gateway, setGateway] = useState(() => firstHost(cidr));
  const [dns, setDns] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  const changeCidr = (next: string) => {
    // The gateway follows the range until the user types another one.
    if (gateway === firstHost(cidr)) setGateway(firstHost(next));
    setCidr(next);
  };

  const submit = async () => {
    if (!name.trim()) return "Enter a name.";
    if (!datacenterId) return "Select a datacenter.";
    const problem = subnetCidrError(cidr, vpcCidr, usedCidrs);
    if (problem) return problem;
    if (!isHostIn(gateway, cidr)) return "The gateway must be an address inside the range.";
    const dnsServers = dns.split(/[\s,]+/).filter(Boolean);
    const wrong = dnsServers.find((server) => parseIpv4(server) === null);
    if (wrong) return `${wrong} is not an IPv4 address.`;
    await net.api.createSubnet({
      name: name.trim(),
      cidr: cidr.trim(),
      datacenterId,
      gatewayIp: gateway.trim(),
      dnsServers,
      public: isPublic,
    });
    await net.subnets.reload();
  };

  return (
    <ActionDialog
      title="Create subnet"
      submitLabel="Create subnet"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="web" />
      <SelectField
        label="Datacenter"
        value={datacenterId}
        onChange={setDatacenterId}
        placeholder="Select a datacenter"
        options={(net.datacenters.data ?? []).map(({ id, name }) => ({ value: id, label: name }))}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="IPv4 range"
          value={cidr}
          onChange={changeCidr}
          helperText={`Inside ${vpcCidr}`}
        />
        <TextField label="Gateway" value={gateway} onChange={setGateway} />
      </div>
      <TextField
        label="DNS servers (optional)"
        value={dns}
        onChange={setDns}
        placeholder="1.1.1.1, 8.8.8.8"
      />
      <Checkbox
        checked={isPublic}
        onChange={(event) => setIsPublic(event.target.checked)}
        label="Public subnet"
        helperText="Needed for NAT gateways. VMs are only reachable from the internet with a floating IP."
      />
    </ActionDialog>
  );
}

/** Which stacks may attach VMs to a subnet. */
function SubnetAccessDialog({
  net,
  subnet,
  onClose,
}: {
  net: VpcNetwork;
  subnet: Subnet;
  onClose: () => void;
}) {
  const { can } = useCapabilities();
  const { api, tenantId } = net;
  const { id: subnetId, datacenterId } = subnet;
  const access = useLoaded(useCallback(() => api.subnetAccess(subnetId), [api, subnetId]));
  const stacks = useLoaded(
    useCallback(() => fetchStacks(tenantId, datacenterId), [tenantId, datacenterId])
  );
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const canChange = can("network", "manageSubnetAccess");

  const nameOf = ({ principalType, principalId }: SubnetAccess) => {
    if (principalType === "ROLE" && principalId === tenantId) return "All stacks of the tenant";
    if (principalType === "STACK") {
      const stack = stacks.data?.find((candidate) => candidate.id === principalId);
      return `Stack ${stack?.name ?? principalId}`;
    }
    return `${principalType === "USER" ? "User" : "Role"} ${principalId}`;
  };

  const change = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      setSelected("");
      await access.reload();
    } catch (error) {
      setProblem(describeError(error));
    }
    setBusy(false);
  };

  const allow = () =>
    selected === tenantId
      ? api.allowOnSubnet(subnetId, "ROLE", tenantId, ["ATTACH", "VIEW"])
      : api.allowOnSubnet(subnetId, "STACK", selected, ["ATTACH", "VIEW"]);

  const allowed = new Set(access.data?.map((entry) => entry.principalId));
  const candidates = [
    { value: tenantId, label: "All stacks of the tenant" },
    ...(stacks.data ?? []).map((stack) => ({ value: stack.id, label: `Stack ${stack.name}` })),
  ].filter((option) => !allowed.has(option.value));

  return (
    <Modal isOpen onClose={onClose} title={`Who can use ${subnet.name}`}>
      <p className="mb-4 text-sm text-console-muted">
        A new subnet is open to all stacks. To limit it, remove that entry and add single stacks.
        VMs that are already attached stay attached.
      </p>
      {access.data ? (
        <ul className="divide-y divide-console-separator rounded-lg border border-panel">
          {access.data.length === 0 && (
            <li className="px-4 py-3 text-sm text-console-muted">No stack can use this subnet.</li>
          )}
          {access.data.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0 break-words text-sm text-content">
                {nameOf(entry)}
                {!entry.permissions.includes("ATTACH") && (
                  <span className="text-console-muted"> (cannot attach VMs)</span>
                )}
              </span>
              {canChange && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  aria-label={`Remove ${nameOf(entry)}`}
                  onClick={() => void change(() => api.revokeOnSubnet(subnetId, entry.id))}
                >
                  <Trash2 size={16} aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : access.error ? (
        <LoadError what="access" message={describeError(access.error)} onRetry={access.reload} />
      ) : (
        <LoadingRows what="access" />
      )}
      {canChange && access.data && (
        <div className="mt-4 flex items-end gap-2">
          <SelectField
            label="Allow"
            value={selected}
            onChange={setSelected}
            placeholder="Select a stack"
            options={candidates}
          />
          <Button onClick={() => void change(allow)} disabled={!selected || busy}>
            Add
          </Button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-3 text-sm text-error-700">
          {problem}
        </p>
      )}
    </Modal>
  );
}

export function SubnetsTab({ net }: { net: VpcNetwork }) {
  const { can } = useCapabilities();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Subnet | null>(null);
  const [sharing, setSharing] = useState<Subnet | null>(null);
  const canEdit = can("network", "editContents");

  const columns: Column<Subnet>[] = [
    {
      key: "name",
      header: "Name",
      cell: (row) => <span className="font-medium">{row.name}</span>,
      sortable: true,
    },
    { key: "status", header: "Status", cell: (row) => <ResourceStatus status={row.status} /> },
    { key: "cidr", header: "IPv4 range", cell: (row) => row.cidr, sortable: true },
    { key: "gatewayIp", header: "Gateway", cell: (row) => row.gatewayIp || "—" },
    { key: "public", header: "Type", cell: (row) => (row.public ? "Public" : "Private") },
    {
      key: "datacenterId",
      header: "Datacenter",
      cell: (row) => net.datacenterName(row.datacenterId),
    },
    {
      key: "dnsServers",
      header: "DNS servers",
      cell: (row) => row.dnsServers?.join(", ") || "—",
      hiddenByDefault: true,
    },
  ];

  return (
    <>
      <TableIntro
        text="VMs get their network from a subnet. A subnet belongs to one datacenter."
        action={
          canEdit && (
            <Button
              onClick={() => setCreating(true)}
              leftIcon={<Plus size={16} />}
              disabled={!net.vpc.data || !net.subnets.data || !net.datacenters.data}
            >
              Create subnet
            </Button>
          )
        }
      />
      <ResourceTable
        what="subnets"
        filterPlaceholder="Search by name, IPv4 range or gateway"
        loaded={net.subnets}
        columns={columns}
        emptyMessage="No subnets yet"
        actions={(row) => [
          { label: "Who can use it", onClick: () => setSharing(row) },
          ...(canEdit && row.status !== "DELETING"
            ? [{ label: "Delete", variant: "danger" as const, onClick: () => setDeleting(row) }]
            : []),
        ]}
      />
      {creating && <CreateSubnetDialog net={net} onClose={() => setCreating(false)} />}
      {sharing && (
        <SubnetAccessDialog net={net} subnet={sharing} onClose={() => setSharing(null)} />
      )}
      {deleting && (
        <ActionDialog
          title={`Delete ${deleting.name}?`}
          submitLabel="Delete subnet"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await net.api.deleteSubnet(deleting.id);
            await net.subnets.reload();
          }}
        >
          <p className="text-sm text-content">
            The network {deleting.cidr} is removed from the hypervisor. This works only when no VM
            uses it.
          </p>
        </ActionDialog>
      )}
    </>
  );
}
