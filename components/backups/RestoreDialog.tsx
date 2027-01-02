"use client";

import { useCallback, useState } from "react";
import { ApprovalNotice, useApprovalNote } from "@/components/approvals/ApprovalNotice";
import { PluginNotes } from "@/components/approvals/PluginNotes";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { MonthlyEstimate } from "@/components/showback/MonthlyEstimate";
import { useEstimate } from "@/components/showback/useEstimate";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { useSubnetChoices } from "@/components/vm/NicFields";
import { fetchVmStorageClasses } from "@/lib/api/vm";
import type { HeldRequest } from "@/lib/approvals";
import {
  fetchBackupOptions,
  policiesFor,
  restoreAsNew,
  restoreOver,
  type Backup,
} from "@/lib/backups";
import { useCapabilities } from "@/lib/capabilities-context";
import { fetchTenantDatacenterGrants, grantDatacenterId } from "@/lib/content-library-placement";
import { vmEstimate } from "@/lib/showback";
import { fetchDefaultStorageClass } from "@/lib/storage-classes";
import { useLoaded } from "@/lib/use-loaded";
import { useVmTasks } from "@/lib/vm-tasks-context";
import type { Vm } from "@/types/vm";

type Mode = "NEW" | "OVER";

/** A name for the copy that is short enough. */
export const copyName = (name: string) => `${name.slice(0, 54).replace(/-+$/, "")}-restored`;

/** Restores a backup, as a new VM unless the user picks the VM itself. Mount it to open it. */
export function RestoreDialog({
  tenantId,
  backup,
  vmName,
  vm,
  onStarted,
  onHeld,
  onClose,
}: {
  tenantId: string;
  backup: Backup;
  vmName: string;
  /** The VM of the backup. Left out when it was deleted: then only a new VM is possible. */
  vm?: Vm;
  onStarted: () => void;
  /** Receives the request when the new VM waits for approval. */
  onHeld: (held: HeldRequest) => void;
  onClose: () => void;
}) {
  const { can } = useCapabilities();
  const { follow } = useVmTasks();
  const canCreate = can("vm", "create");
  const [mode, setMode] = useState<Mode>(canCreate || !vm ? "NEW" : "OVER");

  const [name, setName] = useState(() => copyName(vmName));
  const [chosenGrant, setChosenGrant] = useState("");
  const [storageClass, setStorageClass] = useState("");
  const [subnetId, setSubnetId] = useState("");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [chosenPolicy, setChosenPolicy] = useState<string | null>(null);
  const [start, setStart] = useState(false);

  const [backUpFirst, setBackUpFirst] = useState(true);
  const [typedName, setTypedName] = useState("");

  const loadGrants = useCallback(() => fetchTenantDatacenterGrants(tenantId), [tenantId]);
  const loadOptions = useCallback(() => fetchBackupOptions(tenantId), [tenantId]);
  const grants = useLoaded(loadGrants);
  const options = useLoaded(loadOptions);
  const grantId = chosenGrant || vm?.tenant_datacenter_grant_id || grants.data?.[0]?.id || "";
  const grant = grants.data?.find(({ id }) => id === grantId);
  const datacenterId = grant && grantDatacenterId(grant);
  const loadClasses = useCallback(
    () => fetchVmStorageClasses(tenantId, datacenterId!),
    [tenantId, datacenterId]
  );
  const classes = useLoaded(datacenterId ? loadClasses : null);
  const loadDefaultClass = useCallback(
    () => fetchDefaultStorageClass(tenantId, datacenterId!),
    [tenantId, datacenterId]
  );
  const { data: defaultClass } = useLoaded(datacenterId ? loadDefaultClass : null);
  const subnets = useSubnetChoices(tenantId, datacenterId);
  const subnet = subnets.data?.find(({ id }) => id === subnetId);
  const { policies, defaultId } = policiesFor(options.data, grantId);
  const policyId = chosenPolicy ?? defaultId;

  const { cpus, memoryMb, diskMb } = backup;
  const estimate = useEstimate(
    mode === "NEW" && cpus && memoryMb && diskMb
      ? vmEstimate(
          tenantId,
          [
            {
              cpus,
              memoryMb,
              disks: [
                { sizeMb: diskMb, storageClass: storageClass || (defaultClass ?? undefined) },
              ],
              name: name.trim() || undefined,
            },
          ],
          grantId || undefined
        )
      : null
  );
  const approval = useApprovalNote(estimate?.approval);

  // A broken VM can be replaced too: that is what backups are for.
  const isReplaceable = (vm?.status === "STOPPED" || vm?.status === "ERROR") && !vm.current_task;
  const canSubmit = mode === "NEW" ? Boolean(name.trim() && grantId) : typedName === vmName;

  const submit = async () => {
    if (mode === "OVER" && vm) {
      const { jobId } = await restoreOver(tenantId, vm.id, {
        backupId: backup.id,
        vmName: typedName,
        backUpFirst,
      });
      follow({ jobId, jobType: "VM_RESTORE", vmId: vm.id, vmName });
    } else {
      const newName = name.trim();
      const answer = await restoreAsNew(tenantId, backup.id, {
        name: newName,
        tenantDatacenterGrantId: grantId,
        ...(storageClass ? { storageClass } : {}),
        nics: subnet ? [{ subnetId: subnet.id, securityGroupIds: groupIds }] : [],
        ...(policyId ? { backupPolicyId: policyId } : {}),
        start,
        ...(approval.note ? { approvalNote: approval.note } : {}),
      });
      if (answer.approval) onHeld(answer.approval);
      else {
        follow({
          jobId: answer.jobId,
          jobType: "VM_RESTORE",
          vmId: answer.vmId,
          vmName: newName,
        });
      }
    }
    onStarted();
  };

  return (
    <ActionDialog
      title={`Restore ${vmName}`}
      submitLabel={
        mode === "OVER" ? "Replace the VM" : approval.isNeeded ? "Request approval" : "Restore"
      }
      danger={mode === "OVER"}
      submitDisabled={!canSubmit || (mode === "OVER" && !isReplaceable)}
      size="lg"
      onSubmit={submit}
      onClose={onClose}
    >
      <p className="text-sm text-content">
        From the backup of {formatDetailDate(backup.madeAt)}
        {backup.note && `, "${backup.note}"`}.
      </p>
      {vm && (
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Where to restore</legend>
          {(
            [
              ["NEW", "As a new VM", `${vmName} does not change.`, !canCreate],
              ["OVER", "Over this VM", `${vmName} goes back to the backup.`, false],
            ] as const
          ).map(([value, label, hint, disabled]) => (
            <label
              key={value}
              className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${
                mode === value ? "border-accent-line bg-accent-soft" : "border-panel"
              }`}
            >
              <input
                type="radio"
                name="restore-mode"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
                disabled={disabled}
                className="mt-0.5"
              />
              <span>
                <span className="block font-medium text-content">{label}</span>
                <span className="block text-console-muted">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {mode === "NEW" ? (
        <>
          <p className="text-sm text-content-secondary">
            The new VM is a copy: inside it has the same host name and the same accounts as {vmName}
            . Change them before both run in one network.
          </p>
          <TextField label="Name of the new VM" value={name} onChange={setName} />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Datacenter"
              value={grantId}
              onChange={(id) => {
                setChosenGrant(id);
                setStorageClass("");
                setSubnetId("");
                setGroupIds([]);
                setChosenPolicy(null);
              }}
              options={(grants.data ?? []).map((item) => ({
                value: item.id,
                label: item.datacenter?.name ?? item.datacenterId,
              }))}
              helperText="One on the cluster where the backup was made."
            />
            <SelectField
              label="Storage class"
              value={storageClass}
              onChange={setStorageClass}
              options={[
                {
                  value: "",
                  label: defaultClass ? `Default (${defaultClass})` : "Default",
                },
                ...(classes.data ?? []).map((value) => ({ value, label: value })),
              ]}
            />
            <SelectField
              label="Network"
              value={subnetId}
              onChange={(id) => {
                setSubnetId(id);
                setGroupIds([]);
              }}
              options={[
                { value: "", label: "No network card" },
                ...(subnets.data ?? []).map(({ id, vpcName, name: subnetName, cidr }) => ({
                  value: id,
                  label: `${vpcName} / ${subnetName} (${cidr})`,
                })),
              ]}
              helperText="The network cards of the backup are not restored. A new one gets a new address."
            />
            {policies.length > 0 && (
              <SelectField
                label="Backup policy"
                value={policyId}
                onChange={setChosenPolicy}
                options={[
                  ...(defaultId ? [] : [{ value: "", label: "No backups" }]),
                  ...policies.map(({ id, name: policy }) => ({ value: id, label: policy })),
                ]}
              />
            )}
          </div>
          {subnet && (
            <p className="text-sm text-console-muted">
              The new VM gets a free address of the subnet. Its system may still have the address of
              the original VM, so set the new one in the system. The VM page shows it.
            </p>
          )}
          {subnet && subnet.securityGroups.length > 0 && (
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium text-content">Security groups</legend>
              {subnet.securityGroups.map((group) => (
                <Checkbox
                  key={group.id}
                  size="sm"
                  label={group.name}
                  checked={groupIds.includes(group.id)}
                  onChange={(event) =>
                    setGroupIds(
                      event.target.checked
                        ? [...groupIds, group.id]
                        : groupIds.filter((id) => id !== group.id)
                    )
                  }
                />
              ))}
            </fieldset>
          )}
          <Checkbox
            label="Start it afterwards"
            checked={start}
            onChange={(event) => setStart(event.target.checked)}
          />
          <MonthlyEstimate estimate={estimate} />
          <PluginNotes preview={estimate?.preview} failed={estimate?.previewFailed} />
          <ApprovalNotice
            forecast={estimate?.approval}
            note={approval.text}
            onNoteChange={approval.setText}
          />
        </>
      ) : (
        <>
          <div className="rounded-lg bg-error-50 px-3 py-2 text-sm text-error-700">
            <p className="font-medium">This is lost:</p>
            <ul className="mt-1 list-disc pl-4">
              <li>Everything that changed on its disks since {formatDetailDate(backup.madeAt)}</li>
              <li>All its snapshots</li>
              <li>Disks that it got since then</li>
            </ul>
          </div>
          <p className="text-sm text-content-secondary">
            The VM keeps its name, network cards, backup policy and expiry date.
          </p>
          <Checkbox
            label="Back up the current state first"
            checked={backUpFirst}
            onChange={(event) => setBackUpFirst(event.target.checked)}
          />
          {vm?.status === "ERROR" && (
            <p className="text-sm text-content-secondary">
              The VM is replaced only if that backup works. Turn it off if the VM is too broken to
              be backed up.
            </p>
          )}
          {!isReplaceable && (
            <p role="status" className="text-sm text-warning-700">
              Stop the VM first. Only a stopped VM can be replaced.
            </p>
          )}
          <TextField
            label={`Type ${vmName} to confirm`}
            value={typedName}
            onChange={setTypedName}
          />
        </>
      )}
    </ActionDialog>
  );
}
