"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import {
  AssignAddressesDialog,
  type PoolChoice,
} from "@/components/networking/AssignAddressesDialog";
import { RemoveAssignmentDialog } from "@/components/networking/RemoveAssignmentDialog";
import { LimitHint } from "@/components/tenants/LimitHint";
import { Button } from "@/components/ui/atoms/button";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { TextField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import {
  datacenterNetworkApi,
  fetchPublicAddresses,
  fetchTenantAssignments,
  fetchTenantDatacenters,
  networkPolicyApi,
} from "@/lib/api/networking";
import {
  countAddresses,
  describeRange,
  describeUse,
  limitHint,
  toLimitsForm,
  toLimitsInput,
} from "@/lib/public-addresses";
import { useLoaded } from "@/lib/use-loaded";
import type { NetworkPolicy, PublicIpAssignment } from "@/types/networking";

function LimitsDialog({
  tenantId,
  policy,
  onClose,
  onDone,
}: {
  tenantId: string;
  policy: NetworkPolicy;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [form, setForm] = useState(() => toLimitsForm(policy));
  const set = (values: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...values }));
  return (
    <ActionDialog
      title="Edit network limits"
      submitLabel="Save"
      onClose={onClose}
      onSubmit={async () => {
        const input = toLimitsInput(form);
        if (typeof input === "string") return input;
        await networkPolicyApi(tenantId).update(input);
        await onDone();
      }}
    >
      <div>
        <TextField
          label="VPCs"
          type="number"
          min={0}
          value={form.maxVpcs}
          onChange={(maxVpcs) => set({ maxVpcs })}
        />
        <LimitHint hint={limitHint(form.maxVpcs, policy.usage.vpcs, "In use")} />
      </div>
      <div>
        <TextField
          label="Subnets per VPC"
          type="number"
          min={0}
          value={form.maxSubnetsPerVpc}
          onChange={(maxSubnetsPerVpc) => set({ maxSubnetsPerVpc })}
        />
        <LimitHint
          hint={limitHint(
            form.maxSubnetsPerVpc,
            policy.usage.subnetsInLargestVpc,
            "In the VPC with the most"
          )}
        />
      </div>
      <Checkbox
        label="The tenant may create VPN tunnels"
        checked={form.vpnAllowed}
        onChange={(event) => set({ vpnAllowed: event.target.checked })}
      />
      <Checkbox
        label="VPCs of the tenant may reach external networks"
        helperText={
          policy.outboundAllowed && !form.outboundAllowed
            ? "VMs that use this now lose their access when you save."
            : "VMs without a public address share the outbound address of the edge node. They can also reach your own network, so turn this off if the tenant must not."
        }
        checked={form.outboundAllowed}
        onChange={(event) => set({ outboundAllowed: event.target.checked })}
      />
    </ActionDialog>
  );
}

/** The assignments of the tenant, with what has each address. */
async function fetchAssignments(tenantId: string) {
  const assignments = await fetchTenantAssignments(tenantId);
  const datacenters = [...new Set(assignments.map(({ datacenterId }) => datacenterId))];
  const addresses = (
    await Promise.all(datacenters.map((id) => fetchPublicAddresses(tenantId, id)))
  ).flat();
  return assignments.map((assignment) => ({
    ...assignment,
    addresses: addresses.filter(({ assignmentId }) => assignmentId === assignment.id),
  }));
}

/** What a tenant may have in its networks, and its public addresses. */
export function NetworkCard({ tenantId, tenantName }: { tenantId: string; tenantName: string }) {
  const policy = useLoaded(useCallback(() => networkPolicyApi(tenantId).get(), [tenantId]));
  const assignments = useLoaded(useCallback(() => fetchAssignments(tenantId), [tenantId]));
  const datacenters = useLoaded(useCallback(() => fetchTenantDatacenters(tenantId), [tenantId]));
  const pools = useLoaded(
    useCallback(async (): Promise<PoolChoice[]> => {
      const all = await fetchTenantDatacenters(tenantId);
      const lists = await Promise.all(
        all.map(async ({ id, name }) =>
          (await datacenterNetworkApi(id).publicIpPools()).map((pool) => ({
            ...pool,
            datacenterName: name,
          }))
        )
      );
      return lists.flat();
    }, [tenantId])
  );
  const [dialog, setDialog] = useState<
    { kind: "limits" | "assign" } | { kind: "remove"; assignment: PublicIpAssignment } | null
  >(null);
  const close = () => setDialog(null);
  const limits = policy.data;

  return (
    <div className="space-y-8">
      <div>
        <TableIntro
          text="How many networks this tenant may have."
          action={
            <Button
              variant="secondary"
              disabled={!limits}
              onClick={() => setDialog({ kind: "limits" })}
            >
              Edit limits
            </Button>
          }
        />
        {policy.error ? (
          <LoadError what="the network limits" onRetry={policy.reload} />
        ) : (
          limits && (
            <dl className="grid gap-4 rounded-lg border border-panel p-4 text-sm sm:grid-cols-4">
              {[
                ["VPCs", `${limits.usage.vpcs} of ${limits.maxVpcs}`],
                [
                  "Subnets in the largest VPC",
                  `${limits.usage.subnetsInLargestVpc} of ${limits.maxSubnetsPerVpc}`,
                ],
                ["VPN tunnels", limits.vpnAllowed ? "Allowed" : "Not allowed"],
                ["Outbound access", limits.outboundAllowed ? "Allowed" : "Not allowed"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-console-muted">{label}</dt>
                  <dd className="font-medium text-content">{value}</dd>
                </div>
              ))}
            </dl>
          )
        )}
      </div>
      <div>
        <TableIntro
          text="The tenant can use only these public addresses. VMs that are reached from outside, NAT gateways, load balancers and VPN tunnels each need one."
          action={
            <Button
              disabled={!pools.data}
              onClick={() => setDialog({ kind: "assign" })}
              leftIcon={<Plus size={16} />}
            >
              Assign addresses
            </Button>
          }
        />
        <ResourceTable
          what="assigned addresses"
          filterPlaceholder="Search by address"
          loaded={assignments}
          emptyMessage="No public addresses are assigned to this tenant yet"
          labelOf={(row) => describeRange(row.firstAddress, row.lastAddress)}
          columns={[
            {
              key: "firstAddress",
              header: "Addresses",
              cell: (row) => (
                <span className="font-medium">
                  {describeRange(row.firstAddress, row.lastAddress)}
                </span>
              ),
            },
            {
              key: "datacenterId",
              header: "Datacenter",
              cell: (row) =>
                datacenters.data?.find(({ id }) => id === row.datacenterId)?.name ?? "—",
            },
            {
              key: "lastAddress",
              header: "Free",
              cell: (row) =>
                `${row.addresses.filter(({ state }) => state === "FREE").length} of ${countAddresses(row.firstAddress, row.lastAddress)}`,
            },
            { key: "addresses", header: "In use", cell: (row) => describeUse(row.addresses) },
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
      {dialog?.kind === "limits" && limits && (
        <LimitsDialog tenantId={tenantId} policy={limits} onClose={close} onDone={policy.reload} />
      )}
      {dialog?.kind === "assign" && (
        <AssignAddressesDialog
          pools={pools.data ?? []}
          tenants={[{ id: tenantId, name: tenantName }]}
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
    </div>
  );
}
