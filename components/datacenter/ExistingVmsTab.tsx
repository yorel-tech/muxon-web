"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { AdoptVmModal } from "@/components/datacenter/AdoptVmModal";
import { ReleaseVmModal } from "@/components/datacenter/ReleaseVmModal";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge, type BadgeProps } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Table, type Column } from "@/components/ui/organisms/table";
import {
  fetchAdoptedVms,
  fetchUnmanagedVms,
  type AdoptedVm,
  type UnmanagedVm,
  type VmPowerState,
} from "@/lib/api/vm-adoption";
import { formatMb } from "@/lib/vm";

const POWER: Record<VmPowerState, { label: string; variant: BadgeProps["variant"] }> = {
  ON: { label: "On", variant: "success" },
  OFF: { label: "Off", variant: "secondary" },
  SUSPENDED: { label: "Suspended", variant: "warning" },
  UNKNOWN: { label: "Unknown", variant: "outline" },
};

function PowerBadge({ state }: { state: VmPowerState }) {
  const { label, variant } = POWER[state] ?? POWER.UNKNOWN;
  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}

interface LoadState<T> {
  items: T[];
  isLoading: boolean;
  error: string | null;
}

/** Loads a list when the component mounts and again on `reload`. */
function useList<T>(fetchItems: () => Promise<T[]>): LoadState<T> & { reload: () => void } {
  const [state, setState] = useState<LoadState<T>>({ items: [], isLoading: true, error: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((previous) => ({ ...previous, isLoading: true, error: null }));
    fetchItems()
      .then((items) => {
        if (!cancelled) setState({ items, isLoading: false, error: null });
      })
      .catch((error) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "Unknown error";
        setState({ items: [], isLoading: false, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [fetchItems, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}

/** VMs that were on Proxmox before Muxon managed them: adopt them, or release them again. */
export function ExistingVmsTab({ datacenterId }: { datacenterId: string }) {
  const [adopting, setAdopting] = useState<UnmanagedVm | null>(null);
  const [releasing, setReleasing] = useState<AdoptedVm | null>(null);
  const unmanaged = useList(useCallback(() => fetchUnmanagedVms(datacenterId), [datacenterId]));
  const adopted = useList(useCallback(() => fetchAdoptedVms(datacenterId), [datacenterId]));

  const reloadAll = () => {
    unmanaged.reload();
    adopted.reload();
  };

  const unmanagedColumns: Column<UnmanagedVm>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (vm) => (
        <div>
          <p className="font-medium">{vm.name}</p>
          {vm.blockedReason && (
            <p className="max-w-md whitespace-normal text-xs text-console-muted">
              {vm.blockedReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "externalId",
      header: "Proxmox ID",
      sortable: true,
      sortValue: (vm) => Number(vm.externalId),
      cell: (vm) => <span className="tabular-nums">{vm.externalId}</span>,
    },
    { key: "nodeName", header: "Node", sortable: true, cell: (vm) => vm.nodeName ?? "—" },
    {
      key: "powerState",
      header: "Power",
      sortable: true,
      cell: (vm) => <PowerBadge state={vm.powerState} />,
    },
    { key: "cpus", header: "CPU", sortable: true, cell: (vm) => vm.cpus },
    {
      key: "memoryMb",
      header: "Memory",
      sortable: true,
      cell: (vm) => formatMb(vm.memoryMb),
    },
    {
      key: "actions",
      header: "",
      cell: (vm) => (
        <Button
          size="sm"
          variant="secondary"
          disabled={Boolean(vm.blockedReason)}
          title={vm.blockedReason ?? undefined}
          aria-label={`Adopt ${vm.name}`}
          onClick={() => setAdopting(vm)}
        >
          Adopt
        </Button>
      ),
    },
  ];

  const adoptedColumns: Column<AdoptedVm>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (vm) => <span className="font-medium">{vm.name}</span>,
    },
    {
      key: "externalId",
      header: "Proxmox ID",
      sortable: true,
      sortValue: (vm) => Number(vm.externalId),
      cell: (vm) => <span className="tabular-nums">{vm.externalId ?? "—"}</span>,
    },
    { key: "tenantName", header: "Tenant", sortable: true, cell: (vm) => vm.tenantName ?? "—" },
    {
      key: "powerState",
      header: "Power",
      sortable: true,
      cell: (vm) => <PowerBadge state={vm.powerState} />,
    },
    {
      key: "adoptedAt",
      header: "Adopted",
      sortable: true,
      cell: (vm) => formatDetailDate(vm.adoptedAt),
    },
    {
      key: "actions",
      header: "",
      cell: (vm) => (
        <Button
          size="sm"
          variant="secondary"
          aria-label={`Release ${vm.name}`}
          onClick={() => setReleasing(vm)}
        >
          Release
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <section aria-labelledby="unmanaged-vms">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="unmanaged-vms" className="font-semibold text-content">
              Not managed by Muxon
            </h2>
            <p className="text-sm text-console-muted">
              VMs on Proxmox that Muxon did not create. Adopt one to give it to a tenant.
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            isLoading={unmanaged.isLoading}
            disabled={unmanaged.isLoading}
            onClick={reloadAll}
          >
            Refresh
          </Button>
        </div>
        {unmanaged.error ? (
          <LoadError what="VMs from Proxmox" message={unmanaged.error} onRetry={unmanaged.reload} />
        ) : (
          <Table
            columns={unmanagedColumns}
            data={unmanaged.items}
            isLoading={unmanaged.isLoading && unmanaged.items.length === 0}
            getRowId={(vm: UnmanagedVm) => vm.externalId}
            itemLabel="VMs"
            filterPlaceholder="Search VMs"
            emptyMessage="Muxon manages every VM on this Proxmox"
          />
        )}
      </section>

      <section aria-labelledby="adopted-vms">
        <div className="mb-3">
          <h2 id="adopted-vms" className="font-semibold text-content">
            Adopted
          </h2>
          <p className="text-sm text-console-muted">
            Release a VM to take it out of Muxon. It stays on Proxmox.
          </p>
        </div>
        {adopted.error ? (
          <LoadError what="adopted VMs" message={adopted.error} onRetry={adopted.reload} />
        ) : (
          <Table
            columns={adoptedColumns}
            data={adopted.items}
            isLoading={adopted.isLoading && adopted.items.length === 0}
            getRowId={(vm: AdoptedVm) => vm.id}
            itemLabel="adopted VMs"
            filterPlaceholder="Search adopted VMs"
            emptyMessage="No adopted VMs"
          />
        )}
      </section>

      {adopting && (
        <AdoptVmModal
          datacenterId={datacenterId}
          vm={adopting}
          onClose={() => setAdopting(null)}
          onAdopted={reloadAll}
        />
      )}
      {releasing && (
        <ReleaseVmModal
          datacenterId={datacenterId}
          vm={releasing}
          onClose={() => setReleasing(null)}
          onReleased={reloadAll}
        />
      )}
    </div>
  );
}
