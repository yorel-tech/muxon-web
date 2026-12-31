"use client";

import { useCallback, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { BackupPolicyModal, policyFromJob } from "@/components/backups/BackupPolicyModal";
import { BackupStatusBadge } from "@/components/backups/BackupStatusBadge";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import {
  deleteBackupPolicy,
  describeRetention,
  describeSchedule,
  fetchBackupClusters,
  fetchBackupPolicies,
  fetchBackupPolicyVms,
  type BackupCluster,
  type BackupPolicy,
  type BackupPolicyInput,
  type BackupPolicyVm,
  type BackupStorage,
  type OtherJob,
} from "@/lib/backups";
import { formatBytes } from "@/lib/format-bytes";
import { describeError } from "@/lib/networking";
import { useLoaded, type Loaded } from "@/lib/use-loaded";

type StorageRow = BackupStorage & { cluster: BackupCluster };
type JobRow = OtherJob & { cluster: BackupCluster };

type Dialog =
  | { kind: "edit"; policy: BackupPolicy | null; initial?: BackupPolicyInput; oldJob?: OtherJob }
  | { kind: "delete"; policy: BackupPolicy }
  | { kind: "vms"; policy: BackupPolicy };

/** The first of the next runs on all clusters. */
function nextRun({ enabled, targets }: BackupPolicy): string | null {
  if (!enabled) return null;
  return targets.flatMap(({ nextRunAt }) => nextRunAt ?? []).sort()[0] ?? null;
}

const VM_COLUMNS: Column<BackupPolicyVm>[] = [
  { key: "name", header: "VM", sortable: true, cell: (row) => row.name },
  { key: "tenantName", header: "Tenant", sortable: true, cell: (row) => row.tenantName },
  {
    key: "status",
    header: "Backups",
    sortable: true,
    cell: (row) => <BackupStatusBadge status={row.status} lastBackupAt={row.lastBackupAt} />,
  },
  {
    key: "reason",
    header: "Reason",
    cell: (row) =>
      row.reason ??
      (row.lastError ? `${formatDetailDate(row.lastErrorAt)}: ${row.lastError}` : "—"),
  },
];

function PolicyVmsDialog({ policy, onClose }: { policy: BackupPolicy; onClose: () => void }) {
  const load = useCallback(() => fetchBackupPolicyVms(policy.id), [policy.id]);
  const vms = useLoaded(load);
  return (
    <Modal isOpen onClose={onClose} title={`VMs with ${policy.name}`} size="xl">
      <Section of={vms} what="the VMs">
        {(rows) => (
          <Table
            itemLabel="VMs"
            columns={VM_COLUMNS}
            data={rows}
            getRowId={(row: BackupPolicyVm) => row.id}
            emptyMessage="No VM has this policy yet."
          />
        )}
      </Section>
    </Modal>
  );
}

/** Shows what is loaded, that it is being loaded, or why it cannot be. */
function Section<T>({
  of,
  what,
  children,
}: {
  of: Loaded<T>;
  what: string;
  children: (data: T) => React.ReactNode;
}) {
  if (of.data) return children(of.data);
  if (of.error) {
    return <LoadError what={what} message={describeError(of.error)} onRetry={of.reload} />;
  }
  return (
    <div className="flex justify-center py-12">
      <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
    </div>
  );
}

const Heading = ({ title, children }: { title: string; children: string }) => (
  <div className="mb-3 mt-10">
    <h2 className="text-lg font-semibold text-content">{title}</h2>
    <p className="text-sm text-console-muted">{children}</p>
  </div>
);

const STORAGE_COLUMNS: Column<StorageRow>[] = [
  { key: "cluster", header: "Cluster", cell: (row) => row.cluster.name },
  {
    key: "name",
    header: "Storage",
    cell: (row) => <span className="font-medium text-content">{row.name}</span>,
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => (row.backupServer ? "Proxmox Backup Server" : row.type),
  },
  {
    key: "freeBytes",
    header: "Free",
    cell: (row) =>
      row.freeBytes == null
        ? "—"
        : `${formatBytes(row.freeBytes, 0)} of ${formatBytes(row.totalBytes, 0)}`,
  },
  {
    key: "problem",
    header: "State",
    cell: (row) =>
      row.problem ??
      (row.missingRights.length > 0
        ? `Missing right in Proxmox: ${row.missingRights.join(", ")}`
        : "Can be used"),
  },
];

export default function BackupsPage() {
  const policies = useLoaded(fetchBackupPolicies);
  const clusters = useLoaded(fetchBackupClusters);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);

  const policyColumns: Column<BackupPolicy>[] = [
    {
      key: "name",
      header: "Policy",
      sortable: true,
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-content">{row.name}</span>
          {!row.enabled && <Badge variant="secondary">Off</Badge>}
        </div>
      ),
    },
    {
      key: "schedule",
      header: "Schedule",
      cell: (row) => (
        <>
          <span className="block">{describeSchedule(row.schedule)}</span>
          <span className="block text-console-muted">{describeRetention(row.retention)}</span>
        </>
      ),
    },
    {
      key: "targets",
      header: "Storages",
      cell: (row) =>
        row.targets.map(({ clusterId, clusterName, storage, problem, warning }) => (
          <span key={clusterId} className="block">
            {clusterName}: {storage}
            {(problem || warning) && (
              <span className={`block ${problem ? "text-error-600" : "text-warning-700"}`}>
                {problem ?? warning}
              </span>
            )}
          </span>
        )),
    },
    { key: "nextRun", header: "Next run", cell: (row) => formatDetailDate(nextRun(row)) },
    {
      key: "vmCount",
      header: "VMs",
      sortable: true,
      cell: (row) => (
        <button
          type="button"
          onClick={() => setDialog({ kind: "vms", policy: row })}
          className="text-left font-medium text-accent-ink hover:underline"
          aria-label={`VMs with ${row.name}`}
        >
          {row.vmCount}
          {row.overdueCount > 0 && (
            <span className="block text-warning-700">{row.overdueCount} overdue</span>
          )}
        </button>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Edit ${row.name}`}
            disabled={!clusters.data}
            onClick={() => setDialog({ kind: "edit", policy: row })}
          >
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Delete ${row.name}`}
            onClick={() => setDialog({ kind: "delete", policy: row })}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const jobColumns: Column<JobRow>[] = [
    { key: "cluster", header: "Cluster", cell: (row) => row.cluster.name },
    {
      key: "id",
      header: "Job",
      cell: (row) => (
        <>
          <span className="block font-medium text-content">{row.comment || row.id}</span>
          {!row.enabled && <Badge variant="secondary">Off</Badge>}
        </>
      ),
    },
    { key: "schedule", header: "Schedule", cell: (row) => row.schedule ?? "—" },
    { key: "storage", header: "Storage", cell: (row) => row.storage ?? "—" },
    {
      key: "vms",
      header: "VMs in Muxon",
      cell: (row) => {
        const twice = row.vms.filter((vm) => vm.backedUpTwice).map((vm) => vm.name);
        return (
          <>
            <span className="block">
              {row.vms.length === 0 ? "None" : row.vms.map((vm) => vm.name).join(", ")}
            </span>
            {row.enabled && twice.length > 0 && (
              <span className="block text-warning-700">Backed up twice: {twice.join(", ")}</span>
            )}
          </>
        );
      },
    },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Start a policy from ${row.comment || row.id}`}
            onClick={() =>
              setDialog({
                kind: "edit",
                policy: null,
                initial: policyFromJob(row, row.cluster),
                oldJob: row,
              })
            }
          >
            Start a policy from it
          </Button>
        </div>
      ),
    },
  ];

  const silent = clusters.data?.filter(({ error }) => error) ?? [];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Backups"
          description="A policy says when VMs are backed up, where to and for how long. Proxmox runs the backups, also while Muxon is down. Choose on each tenant's page which policies it can use."
          actions={
            <Button
              leftIcon={<Plus size={16} />}
              disabled={!clusters.data || !policies.data}
              onClick={() => setDialog({ kind: "edit", policy: null })}
            >
              New policy
            </Button>
          }
        />
        <DataRegion>
          <Section of={policies} what="the backup policies">
            {(rows) => (
              <Table
                itemLabel="backup policies"
                columns={policyColumns}
                data={rows}
                getRowId={(row: BackupPolicy) => row.id}
                emptyMessage="No backup policy yet. VMs are not backed up by Muxon."
              />
            )}
          </Section>
        </DataRegion>

        <Heading title="Backup storages">
          Every storage in Proxmox that a policy could use, as Proxmox reports it now.
        </Heading>
        {silent.map(({ id, name, error }) => (
          <p key={id} role="alert" className="mb-3 text-sm text-error-600">
            {name} did not answer: {error}
          </p>
        ))}
        <DataRegion>
          <Section of={clusters} what="the backup storages">
            {(all) => (
              <Table
                itemLabel="backup storages"
                columns={STORAGE_COLUMNS}
                data={all.flatMap((cluster) =>
                  cluster.storages.map((storage) => ({ ...storage, cluster }))
                )}
                getRowId={(row: StorageRow) => `${row.cluster.id}/${row.name}`}
                emptyMessage="No storage for backups. Add one to Proxmox first."
              />
            )}
          </Section>
        </DataRegion>

        {clusters.data?.some(({ otherJobs }) => otherJobs.length > 0) && (
          <>
            <Heading title="Managed in Proxmox">
              Backup jobs that someone set up in Proxmox. Muxon shows them and never changes them.
            </Heading>
            <DataRegion>
              <Table
                itemLabel="jobs"
                columns={jobColumns}
                data={clusters.data.flatMap((cluster) =>
                  cluster.otherJobs.map((job) => ({ ...job, cluster }))
                )}
                getRowId={(row: JobRow) => `${row.cluster.id}/${row.id}`}
              />
            </DataRegion>
          </>
        )}

        {dialog?.kind === "edit" && (
          <BackupPolicyModal
            policy={dialog.policy}
            initial={dialog.initial}
            oldJob={dialog.oldJob}
            clusters={clusters.data ?? []}
            onClose={close}
            onSaved={() => void policies.reload()}
          />
        )}
        {dialog?.kind === "vms" && <PolicyVmsDialog policy={dialog.policy} onClose={close} />}
        {dialog?.kind === "delete" && (
          <ActionDialog
            title={`Delete ${dialog.policy.name}?`}
            submitLabel="Delete"
            danger
            onSubmit={async () => {
              await deleteBackupPolicy(dialog.policy.id);
              await policies.reload();
            }}
            onClose={close}
          >
            <p className="text-sm text-content">
              Its jobs are removed from Proxmox. Backups that exist stay. A policy that VMs or
              tenants use cannot be deleted.
            </p>
          </ActionDialog>
        )}
      </div>
    </div>
  );
}
