"use client";

import { use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, Loader2 } from "lucide-react";
import { DetailRow, formatDetailDate } from "@/components/entity-detail/DetailRow";
import { TaskTable } from "@/components/tasks/task-table";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Dropdown } from "@/components/ui/molecules/dropdown";
import { LoadError } from "@/components/ui/molecules/load-error";
import { GuaranteeCard } from "@/components/vm/GuaranteeCard";
import { PlacementCard } from "@/components/vm/PlacementCard";
import { BackupsCard } from "@/components/vm/BackupsCard";
import { CurrentTaskCard } from "@/components/vm/CurrentTaskCard";
import { MoveCard } from "@/components/vm/MoveCard";
import { ExpiryNotice } from "@/components/vm/ExpiryNotice";
import { SnapshotsCard } from "@/components/vm/SnapshotsCard";
import { useVmActions } from "@/components/vm/useVmActions";
import { VmDevicesCard } from "@/components/vm/VmDevicesCard";
import { VmMetricsCard } from "@/components/vm/VmMetricsCard";
import { VmStatusBadge } from "@/components/vm/VmStatusBadge";
import { ApiError } from "@/lib/api";
import { BACKUPS } from "@/lib/backups";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeDevices, PLACEMENT_GROUPS } from "@/lib/placement";
import { useProductInfo } from "@/lib/product-info-context";
import { fetchVm, fetchVmJobs, fetchVmSnapshots } from "@/lib/api/vm";
import { describeClosed } from "@/lib/vm-actions";
import type { Job } from "@/lib/jobs";
import { usePoll } from "@/lib/use-poll";
import { useTenantId } from "@/lib/use-tenant-id";
import { formatMb } from "@/lib/vm";
import { useOnVmTaskEnd } from "@/lib/vm-tasks-context";
import type { Vm, VmSnapshot } from "@/types/vm";

const RECENT_TASKS = 20;

/** Something loaded over and over: the last good answer stays when a later request fails. */
interface Loaded<T> {
  data: T | null;
  error: unknown;
}

function settle<T>(previous: Loaded<T>, result: PromiseSettledResult<T>): Loaded<T> {
  return result.status === "fulfilled"
    ? { data: result.value, error: null }
    : { data: previous.data, error: result.reason };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** One line per value, or nothing when there are none, which shows as a dash. */
function lines(values: (string | null | undefined)[] | null | undefined): ReactNode {
  const present = values?.filter(Boolean) ?? [];
  if (present.length === 0) return undefined;
  return present.map((value, index) => (
    <span key={index} className="block">
      {value}
    </span>
  ));
}

function DetailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="py-2">{children}</CardContent>
    </Card>
  );
}

function VmDetails({ vm, devices }: { vm: Vm; devices: ReactNode }) {
  const { compute, os } = vm.spec ?? {};
  const setup = vm.customization_status;
  const metadata = Object.entries(vm.metadata ?? {});

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <DetailCard title="General">
        <DetailRow label="Description" value={vm.description || undefined} />
        <DetailRow label="Power" value={vm.power_state} />
        <DetailRow label="Datacenter" value={vm.datacenter_name} />
        {vm.node_name && <DetailRow label="Node" value={vm.node_name} />}
        <DetailRow label="Hostname" value={vm.hostname} />
        <DetailRow label="IP addresses" value={lines(vm.ip_addresses)} />
        <DetailRow
          label="Expires"
          value={
            vm.lease
              ? lines([
                  formatDetailDate(vm.lease.expiresAt),
                  vm.lease.source === "STACK" ? "Set on its stack" : null,
                ])
              : "Never"
          }
        />
        <DetailRow label="Tags" value={vm.tags?.join(", ") || undefined} />
        {metadata.length > 0 && (
          <DetailRow label="Metadata" value={lines(metadata.map(([k, v]) => `${k}: ${v}`))} />
        )}
      </DetailCard>

      <DetailCard title="Hardware">
        <DetailRow label="vCPUs" value={compute?.cpus} />
        <DetailRow
          label="Memory"
          value={compute?.memorySizeMb ? formatMb(compute.memorySizeMb) : undefined}
        />
        <DetailRow
          label="Nested virtualization"
          value={compute ? (compute.nestedVirtualization ? "On" : "Off") : undefined}
        />
        {compute?.cpuType && <DetailRow label="CPU type" value={compute.cpuType} />}
        {Boolean(vm.spec?.devices?.length) && (
          <DetailRow label="Devices" value={describeDevices(vm.spec?.devices)} />
        )}
      </DetailCard>

      {devices}

      <DetailCard title="Operating system and media">
        <DetailRow
          label="Operating system"
          value={[os?.distribution ?? os?.type, os?.version].filter(Boolean).join(" ") || undefined}
        />
        <DetailRow label="Image" value={vm.content_item_name ?? vm.content_item_id} />
        <DetailRow
          label="Install ISO"
          value={vm.install_iso_name ?? vm.install_iso_content_item_id}
        />
        <DetailRow
          label="Attached ISOs"
          value={lines(
            vm.attached_iso_names?.length ? vm.attached_iso_names : vm.attached_iso_item_ids
          )}
        />
        {vm.answer_file_format && <DetailRow label="Answer file" value={vm.answer_file_format} />}
        {setup?.phase && (
          <DetailRow label="First-boot setup" value={lines([setup.phase, setup.message])} />
        )}
      </DetailCard>

      <DetailCard title="Identity and history">
        <DetailRow label="VM ID" value={<span className="font-mono text-xs">{vm.id}</span>} />
        {vm.external_id && <DetailRow label="ID on hypervisor" value={vm.external_id} />}
        <DetailRow label="Created" value={formatDetailDate(vm.createdAt)} />
        <DetailRow label="Last started" value={formatDetailDate(vm.started_at)} />
        <DetailRow label="Last stopped" value={formatDetailDate(vm.stopped_at)} />
        <DetailRow label="Updated" value={formatDetailDate(vm.updatedAt)} />
      </DetailCard>
    </div>
  );
}

export default function VmDetailPage({ params }: { params: Promise<{ vmId: string }> }) {
  const { vmId } = use(params);
  const { tenantId } = useTenantId();
  const [vm, setVm] = useState<Loaded<Vm>>({ data: null, error: null });
  const [jobs, setJobs] = useState<Loaded<Job[]>>({ data: null, error: null });

  const [snapshots, setSnapshots] = useState<Loaded<VmSnapshot[]>>({ data: null, error: null });

  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    if (!tenantId) return;
    const current = ++latestLoad.current;
    const [vmResult, jobsResult, snapshotsResult] = await Promise.allSettled([
      fetchVm(tenantId, vmId),
      fetchVmJobs(tenantId, vmId, RECENT_TASKS).then((list) => list?.jobs ?? []),
      fetchVmSnapshots(tenantId, vmId),
    ]);
    if (current !== latestLoad.current) return;
    setVm((previous) => settle(previous, vmResult));
    setJobs((previous) => settle(previous, jobsResult));
    setSnapshots((previous) => settle(previous, snapshotsResult));
  }, [tenantId, vmId]);

  useEffect(() => {
    setVm({ data: null, error: null });
    setJobs({ data: null, error: null });
    setSnapshots({ data: null, error: null });
    void load();
  }, [load]);

  const task = vm.data?.current_task;
  usePoll(load, Boolean(task));
  useOnVmTaskEnd(load);
  const { powerOptionsFor, optionsFor, dialogs } = useVmActions(tenantId, load);

  const { hasCapability } = useProductInfo();
  const { can } = useCapabilities();
  const showsBackups = hasCapability(BACKUPS) && can("backup", "view");
  const showsPlacement = hasCapability(PLACEMENT_GROUPS) && can("placement", "viewGroups");
  const isMissing = vm.error instanceof ApiError && vm.error.status === 404;
  const powerOptions = vm.data ? powerOptionsFor(vm.data) : [];
  const actions = vm.data ? optionsFor(vm.data) : [];
  const closed = vm.data && describeClosed(vm.data);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <Link
          href="/tenant/vms"
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-console-muted transition-colors hover:text-content"
        >
          <ArrowLeft size={18} aria-hidden />
          Back to VMs
        </Link>

        {isMissing ? (
          <Card>
            <p role="alert" className="py-8 text-center text-content">
              This VM was not found in the open tenant.
            </p>
          </Card>
        ) : vm.data ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                <h1 className="break-all text-2xl font-semibold tracking-tight text-content">
                  {vm.data.name}
                </h1>
                <VmStatusBadge vm={vm.data} />
              </div>
              <div className="flex flex-wrap gap-2">
                {powerOptions.map(({ label, variant, disabled, description, onClick }) => (
                  <Button
                    key={label}
                    variant={variant === "danger" ? "danger" : "secondary"}
                    disabled={disabled}
                    title={description}
                    onClick={onClick}
                  >
                    {label}
                  </Button>
                ))}
                {actions.length > 0 && (
                  <Dropdown
                    trigger={
                      <Button variant="secondary" rightIcon={<ChevronDown size={16} aria-hidden />}>
                        Actions
                      </Button>
                    }
                    options={actions}
                    position="right"
                    usePortal
                  />
                )}
              </div>
            </div>

            {closed && <p className="mb-6 text-sm text-console-muted">{closed}</p>}

            {vm.data.lease && <ExpiryNotice lease={vm.data.lease} kind="VM" />}

            {task && <CurrentTaskCard key={task.id} task={task} />}

            <VmDetails
              vm={vm.data}
              devices={<VmDevicesCard vm={vm.data} tenantId={tenantId} onStarted={load} />}
            />

            {tenantId && <MoveCard vm={vm.data} tenantId={tenantId} onChanged={load} />}

            {tenantId && <VmMetricsCard key={vm.data.id} tenantId={tenantId} vmId={vm.data.id} />}
          </>
        ) : vm.error ? (
          <LoadError what="this VM" message={errorText(vm.error)} onRetry={load} />
        ) : (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
          </div>
        )}

        {!isMissing && vm.data && tenantId && showsPlacement && (
          <PlacementCard vm={vm.data} tenantId={tenantId} onChanged={load} />
        )}

        {!isMissing && vm.data?.guarantee && tenantId && (
          <GuaranteeCard
            vm={vm.data}
            guarantee={vm.data.guarantee}
            tenantId={tenantId}
            onChanged={load}
          />
        )}

        {!isMissing && vm.data && tenantId && (
          <SnapshotsCard
            vm={vm.data}
            tenantId={tenantId}
            snapshots={snapshots.data}
            error={snapshots.error}
            onRetry={load}
            onStarted={load}
          />
        )}

        {!isMissing && vm.data && tenantId && showsBackups && (
          <BackupsCard key={vm.data.id} vm={vm.data} tenantId={tenantId} onStarted={load} />
        )}

        {!isMissing && vm.data && (
          <Card className="mt-6">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Recent tasks</CardTitle>
                <Link
                  href="/tenant/tasks"
                  className="text-sm font-medium text-accent-ink hover:underline"
                >
                  View all tasks
                </Link>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {jobs.data ? (
                <TaskTable jobs={jobs.data} emptyMessage="No tasks on this VM yet" hideResource />
              ) : jobs.error ? (
                <LoadError what="recent tasks" message={errorText(jobs.error)} onRetry={load} />
              ) : (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      {dialogs}
    </div>
  );
}
