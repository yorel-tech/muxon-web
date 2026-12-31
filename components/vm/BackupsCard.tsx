"use client";

import { useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { HeldDialog } from "@/components/approvals/HeldDialog";
import { BackupList } from "@/components/backups/BackupList";
import { BackupStatusBadge } from "@/components/backups/BackupStatusBadge";
import { RestoreDialog } from "@/components/backups/RestoreDialog";
import { DetailRow, formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Input } from "@/components/ui/atoms/input";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import type { HeldRequest } from "@/lib/approvals";
import {
  backUpVm,
  deleteBackup,
  describeRetention,
  describeSchedule,
  fetchBackupOptions,
  fetchVmBackups,
  policiesFor,
  setVmBackupPolicy,
  type Backup,
  type VmBackups,
} from "@/lib/backups";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import { useOnVmTaskEnd, useVmTasks } from "@/lib/vm-tasks-context";
import type { Vm } from "@/types/vm";

interface DialogProps {
  vm: Vm;
  tenantId: string;
  data: VmBackups;
  onDone: () => void;
  onClose: () => void;
}

function BackUpNowDialog({ vm, tenantId, data, onDone, onClose }: DialogProps) {
  const { follow } = useVmTasks();
  const [note, setNote] = useState("");
  const [days, setDays] = useState("30");
  const serverDecides = data.retentionBy === "STORAGE";

  const submit = async () => {
    const { jobId } = await backUpVm(tenantId, vm.id, {
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(serverDecides ? {} : { keepDays: Number(days) }),
    });
    follow({ jobId, jobType: "VM_BACKUP", vmId: vm.id, vmName: vm.name });
    onDone();
  };

  return (
    <ActionDialog
      title={`Back up ${vm.name} now?`}
      submitLabel="Back up"
      submitDisabled={!serverDecides && !(Number(days) >= 1)}
      onSubmit={submit}
      onClose={onClose}
    >
      <p className="text-sm text-content">The VM keeps running during the backup.</p>
      <TextField label="Note (optional)" value={note} onChange={setNote} />
      {serverDecides ? (
        <p className="text-sm text-content-secondary">
          The backup server decides how long this backup stays. It can delete it together with the
          scheduled ones.
        </p>
      ) : (
        <Input
          label="Keep for days"
          aria-label="Keep for days"
          type="number"
          min={1}
          max={365}
          value={days}
          onChange={(event) => setDays(event.target.value)}
          helperText="Muxon deletes the backup after that."
          fullWidth
        />
      )}
    </ActionDialog>
  );
}

function PolicyDialog({ vm, tenantId, data, onDone, onClose }: DialogProps) {
  const load = useCallback(() => fetchBackupOptions(tenantId), [tenantId]);
  const options = useLoaded(load);
  const [policyId, setPolicyId] = useState(data.policyId ?? "");
  const { policies } = policiesFor(options.data, vm.tenant_datacenter_grant_id);
  const chosen = policies.find(({ id }) => id === policyId);
  const isListed = !data.policyId || policies.some(({ id }) => id === data.policyId);

  return (
    <ActionDialog
      title={`Backup policy of ${vm.name}`}
      submitLabel="Save"
      submitDisabled={!options.data || policyId === (data.policyId ?? "")}
      onSubmit={async () => {
        await setVmBackupPolicy(tenantId, vm.id, policyId || null);
        onDone();
      }}
      onClose={onClose}
    >
      <SelectField
        label="Policy"
        value={policyId}
        onChange={setPolicyId}
        options={[
          ...(options.data?.allowNoPolicy || !data.policyId
            ? [{ value: "", label: "No backups" }]
            : []),
          ...(isListed ? [] : [{ value: data.policyId!, label: data.policyName ?? "Current" }]),
          ...policies.map(({ id, name }) => ({ value: id, label: name })),
        ]}
      />
      {options.error != null && (
        <p role="alert" className="text-sm text-error-600">
          {describeError(options.error)}
        </p>
      )}
      <p className="text-sm text-console-muted">
        {chosen
          ? `${describeSchedule(chosen.schedule)}. ${describeRetention(chosen.retention)}.`
          : policyId === "" && "The VM gets no new backups. Those that exist stay."}
      </p>
    </ActionDialog>
  );
}

type Dialog = { kind: "now" | "policy" } | { kind: "restore" | "delete"; backup: Backup };

/** The backups of a VM, and what the user can do with them. Enterprise only. */
export function BackupsCard({
  vm,
  tenantId,
  onStarted,
}: {
  vm: Vm;
  tenantId: string;
  /** Called when a job on the VM starts. */
  onStarted: () => void;
}) {
  const { can } = useCapabilities();
  const { follow } = useVmTasks();
  const load = useCallback(() => fetchVmBackups(tenantId, vm.id), [tenantId, vm.id]);
  const { data, error, reload } = useLoaded(load);
  useOnVmTaskEnd(reload);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [held, setHeld] = useState<HeldRequest | null>(null);
  const isBusy = Boolean(vm.current_task);
  const done = () => {
    void reload();
    onStarted();
  };
  const dialogProps = { vm, tenantId, onDone: done, onClose: () => setDialog(null) };
  const manual = data?.backups.filter(({ kind }) => kind === "MANUAL").length ?? 0;
  const isFull = data != null && manual >= data.maxManualBackups;

  return (
    <Card className="mt-6">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Backups</CardTitle>
          {data && (
            <div className="flex gap-2">
              {can("backup", "manage") && (
                <Button variant="secondary" size="sm" onClick={() => setDialog({ kind: "policy" })}>
                  Change policy
                </Button>
              )}
              {can("backup", "create") && data.policyId && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBusy || isFull}
                  title={
                    isFull
                      ? `A VM can have ${data.maxManualBackups} manual backups. Delete one first.`
                      : undefined
                  }
                  onClick={() => setDialog({ kind: "now" })}
                >
                  Back up now
                </Button>
              )}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="py-2">
        {!data ? (
          error ? (
            <LoadError what="the backups" message={describeError(error)} onRetry={reload} />
          ) : (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
            </div>
          )
        ) : (
          <>
            <DetailRow
              label="Status"
              value={<BackupStatusBadge status={data.status} lastBackupAt={data.lastBackupAt} />}
            />
            <DetailRow label="Policy" value={data.policyName ?? "None"} />
            {data.reason && <DetailRow label="Not backed up because" value={data.reason} />}
            <DetailRow label="Last backup" value={formatDetailDate(data.lastBackupAt)} />
            <DetailRow label="Next backup" value={formatDetailDate(data.nextBackupAt)} />
            {Boolean(data.excludedDisks) && (
              <p role="status" className="py-2 text-sm text-warning-700">
                {data.excludedDisks} {data.excludedDisks === 1 ? "disk is" : "disks are"} left out
                of the backups by a setting in Proxmox.
              </p>
            )}
            {data.outdated && (
              <p role="status" className="py-2 text-sm text-warning-700">
                The backup storage cannot be read now. This is what Muxon saw{" "}
                {data.checkedAt ? `on ${formatDetailDate(data.checkedAt)}` : "before"}.
              </p>
            )}
            {data.backups.length === 0 ? (
              <p className="py-6 text-center text-sm text-console-muted">
                No backups of this VM yet
              </p>
            ) : (
              <BackupList
                backups={data.backups}
                actions={(backup) => (
                  <>
                    {can("backup", "restore") && (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Restore the backup of ${formatDetailDate(backup.madeAt)}`}
                        disabled={backup.status !== "AVAILABLE"}
                        onClick={() => setDialog({ kind: "restore", backup })}
                      >
                        Restore
                      </Button>
                    )}
                    {can("backup", "manage") &&
                      backup.kind === "MANUAL" &&
                      data.retentionBy !== "STORAGE" && (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Delete the backup of ${formatDetailDate(backup.madeAt)}`}
                          disabled={isBusy || backup.status !== "AVAILABLE"}
                          onClick={() => setDialog({ kind: "delete", backup })}
                        >
                          Delete
                        </Button>
                      )}
                  </>
                )}
              />
            )}
          </>
        )}
      </CardContent>
      {data && dialog?.kind === "now" && <BackUpNowDialog {...dialogProps} data={data} />}
      {data && dialog?.kind === "policy" && <PolicyDialog {...dialogProps} data={data} />}
      {dialog?.kind === "restore" && (
        <RestoreDialog
          tenantId={tenantId}
          backup={dialog.backup}
          vmName={vm.name}
          vm={vm}
          onStarted={done}
          onHeld={setHeld}
          onClose={dialogProps.onClose}
        />
      )}
      {dialog?.kind === "delete" && (
        <ActionDialog
          title="Delete this backup?"
          submitLabel="Delete"
          danger
          onSubmit={async () => {
            const { jobId } = await deleteBackup(tenantId, dialog.backup.id);
            follow({ jobId, jobType: "VM_BACKUP_DELETE", vmId: vm.id, vmName: vm.name });
            done();
          }}
          onClose={dialogProps.onClose}
        >
          <p className="text-sm text-content">
            The backup of {formatDetailDate(dialog.backup.madeAt)} is removed for good. The VM does
            not change.
          </p>
        </ActionDialog>
      )}
      {held && <HeldDialog held={held} onClose={() => setHeld(null)} />}
    </Card>
  );
}
