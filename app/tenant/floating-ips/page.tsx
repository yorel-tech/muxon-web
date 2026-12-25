"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import {
  allocateFloatingIp,
  fetchAllPages,
  fetchFloatingIps,
  fetchTenantDatacenters,
  floatingIpApi,
} from "@/lib/api/networking";
import { useCapabilities } from "@/lib/capabilities-context";
import { parseIpv4 } from "@/lib/cidr";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
import { useTenantId } from "@/lib/use-tenant-id";
import type { FloatingIp, TenantDatacenter } from "@/types/networking";
import type { Vm } from "@/types/vm";

function AllocateDialog({
  tenantId,
  datacenters,
  onClose,
  onDone,
}: {
  tenantId: string;
  datacenters: TenantDatacenter[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [datacenterId, setDatacenterId] = useState(datacenters[0]?.id ?? "");
  return (
    <ActionDialog
      title="Allocate floating IP"
      submitLabel="Allocate"
      onClose={onClose}
      onSubmit={async () => {
        if (!datacenterId) return "Select a datacenter.";
        await allocateFloatingIp(tenantId, datacenterId);
        await onDone();
      }}
    >
      <SelectField
        label="Datacenter"
        value={datacenterId}
        onChange={setDatacenterId}
        placeholder="Select a datacenter"
        options={datacenters.map(({ id, name }) => ({ value: id, label: name }))}
        helperText="The address comes from a public pool of this datacenter."
      />
    </ActionDialog>
  );
}

function AssociateDialog({
  tenantId,
  ip,
  vms,
  onClose,
  onDone,
}: {
  tenantId: string;
  ip: FloatingIp;
  vms: Vm[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [vmId, setVmId] = useState("");
  const [address, setAddress] = useState("");
  // Only a VM in a subnet can be reached through the network edge.
  const candidates = vms.filter((vm) => vm.spec?.network?.nics?.some((nic) => nic.subnetId));

  return (
    <ActionDialog
      title={`Attach ${ip.ipAddress} to a VM`}
      submitLabel="Attach"
      onClose={onClose}
      onSubmit={async () => {
        if (!vmId) return "Select a VM.";
        if (parseIpv4(address) === null) return "Enter the VM's private IP address.";
        await floatingIpApi(tenantId, ip).associate(vmId, address.trim());
        await onDone();
      }}
    >
      <SelectField
        label="VM"
        value={vmId}
        onChange={(id) => {
          setVmId(id);
          const vm = candidates.find((candidate) => candidate.id === id);
          const nic = vm?.spec?.network?.nics?.find((card) => card.subnetId && card.ip_address);
          setAddress(nic?.ip_address ?? vm?.ip_addresses?.[0] ?? "");
        }}
        placeholder={candidates.length === 0 ? "No VM is in a subnet" : "Select a VM"}
        options={candidates.map(({ id, name }) => ({ value: id, label: name }))}
      />
      <TextField
        label="Private IP address"
        value={address}
        onChange={setAddress}
        helperText="The VM's address in its subnet. Traffic to the floating IP goes there."
      />
    </ActionDialog>
  );
}

type Dialog = { kind: "allocate" } | { kind: "associate" | "detach" | "release"; ip: FloatingIp };

function FloatingIps({ tenantId }: { tenantId: string }) {
  const { can } = useCapabilities();
  const datacenters = useLoaded(useCallback(() => fetchTenantDatacenters(tenantId), [tenantId]));
  const ips = useLoaded(
    useCallback(async () => {
      const all = await fetchTenantDatacenters(tenantId);
      return (await Promise.all(all.map(({ id }) => fetchFloatingIps(tenantId, id)))).flat();
    }, [tenantId])
  );
  const vms = useLoaded(
    useCallback(() => fetchAllPages<Vm>(`/api/v1/tenants/${tenantId}/vms`), [tenantId])
  );
  const { reload } = ips;
  usePoll(reload, ips.data?.some((ip) => ip.status === "RELEASING") ?? false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const canEdit = can("network", "editContents");

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Floating IPs"
          description="Public addresses. Attach one to a VM, a NAT gateway or a load balancer."
          actions={
            canEdit && (
              <Button
                onClick={() => setDialog({ kind: "allocate" })}
                leftIcon={<Plus size={16} />}
                disabled={!datacenters.data}
              >
                Allocate floating IP
              </Button>
            )
          }
        />
        <DataRegion>
          <ResourceTable
            what="floating IPs"
            filterPlaceholder="Search by address or private address"
            loaded={ips}
            emptyMessage="No floating IPs yet"
            labelOf={(row) => row.ipAddress}
            columns={[
              {
                key: "ipAddress",
                header: "Address",
                sortable: true,
                cell: (row) => <span className="font-medium">{row.ipAddress}</span>,
              },
              {
                key: "status",
                header: "Status",
                cell: (row) => (
                  // The API does not say whether a gateway or load balancer uses the address.
                  <ResourceStatus
                    status={row.status}
                    label={row.status === "AVAILABLE" ? "Not on a VM" : undefined}
                  />
                ),
              },
              {
                key: "associatedVmId",
                header: "VM",
                cell: (row) =>
                  row.associatedVmId ? (
                    <Link
                      href={`/tenant/vms/${row.associatedVmId}`}
                      className="text-accent-ink hover:underline"
                    >
                      {vms.data?.find((vm) => vm.id === row.associatedVmId)?.name ?? "Open VM"}
                    </Link>
                  ) : (
                    "—"
                  ),
              },
              {
                key: "associatedPrivateIp",
                header: "Private address",
                cell: (row) => row.associatedPrivateIp || "—",
              },
              {
                key: "datacenterId",
                header: "Datacenter",
                cell: (row) =>
                  datacenters.data?.find(({ id }) => id === row.datacenterId)?.name ?? "—",
              },
              {
                key: "createdAt",
                header: "Allocated",
                sortable: true,
                cell: (row) => formatDetailDate(row.createdAt),
              },
            ]}
            actions={(ip) => {
              if (!canEdit || ip.status === "RELEASING") return [];
              return ip.associatedVmId
                ? [{ label: "Detach from VM", onClick: () => setDialog({ kind: "detach", ip }) }]
                : [
                    ...(ip.status === "AVAILABLE"
                      ? [
                          {
                            label: "Attach to VM",
                            onClick: () => setDialog({ kind: "associate" as const, ip }),
                          },
                        ]
                      : []),
                    {
                      label: "Release",
                      variant: "danger",
                      onClick: () => setDialog({ kind: "release", ip }),
                    },
                  ];
            }}
          />
        </DataRegion>
      </div>
      {dialog?.kind === "allocate" && (
        <AllocateDialog
          tenantId={tenantId}
          datacenters={datacenters.data ?? []}
          onClose={close}
          onDone={reload}
        />
      )}
      {dialog?.kind === "associate" && (
        <AssociateDialog
          tenantId={tenantId}
          ip={dialog.ip}
          vms={vms.data ?? []}
          onClose={close}
          onDone={reload}
        />
      )}
      {dialog?.kind === "detach" && (
        <ActionDialog
          title={`Detach ${dialog.ip.ipAddress}?`}
          submitLabel="Detach"
          danger
          onClose={close}
          onSubmit={async () => {
            await floatingIpApi(tenantId, dialog.ip).disassociate();
            await reload();
          }}
        >
          <p className="text-sm text-content">
            The VM can no longer be reached at this address. The address stays yours.
          </p>
        </ActionDialog>
      )}
      {dialog?.kind === "release" && (
        <ActionDialog
          title={`Release ${dialog.ip.ipAddress}?`}
          submitLabel="Release"
          danger
          onClose={close}
          onSubmit={async () => {
            await floatingIpApi(tenantId, dialog.ip).release();
            await reload();
          }}
        >
          <p className="text-sm text-content">
            The address goes back to the pool, and another tenant can get it.
          </p>
        </ActionDialog>
      )}
    </div>
  );
}

export default function FloatingIpsPage() {
  const { tenantId } = useTenantId();
  return tenantId ? <FloatingIps tenantId={tenantId} /> : null;
}
