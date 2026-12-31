"use client";

import { useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { Input } from "@/components/ui/atoms/input";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import {
  HOUR_STEPS,
  KEEP,
  WEEKDAYS,
  saveBackupPolicy,
  startTogether,
  type BackupCluster,
  type BackupPolicy,
  type BackupPolicyInput,
  type BackupRetention,
  type BackupSchedule,
  type BackupTarget,
  type KeepKey,
  type OtherJob,
} from "@/lib/backups";
import { formatBytes } from "@/lib/format-bytes";

const RIGHTS_HELP = "https://docs.muxon.io/admin-guide/vm-backups";

const NEW_POLICY: BackupPolicyInput = {
  name: "",
  enabled: true,
  schedule: { kind: "DAILY", time: "02:00" },
  retention: { managedBy: "MUXON", keepDaily: 7, keepWeekly: 4 },
  targets: [],
  daysAfterDeletion: 30,
};

/** A new policy that does what a job in Proxmox does, as far as a policy can. */
export function policyFromJob(job: OtherJob, cluster: BackupCluster): BackupPolicyInput {
  const kept = KEEP.filter(({ name }) => job.retention?.[name]);
  const storage = cluster.storages.find(({ name }) => name === job.storage);
  return {
    ...NEW_POLICY,
    name: job.comment?.trim().slice(0, 100) || `${cluster.name} backups`,
    schedule: job.policySchedule ?? NEW_POLICY.schedule,
    retention:
      kept.length > 0
        ? {
            managedBy: "MUXON",
            ...Object.fromEntries(kept.map(({ key, name }) => [key, job.retention![name]])),
          }
        : storage?.backupServer
          ? { managedBy: "STORAGE" }
          : NEW_POLICY.retention,
    targets: storage && !storage.problem ? [{ clusterId: cluster.id, storage: storage.name }] : [],
  };
}

/** Leaves out what does not belong to the chosen kind. */
function cleanSchedule({ kind, everyHours, time, days }: BackupSchedule): BackupSchedule {
  if (kind === "HOURLY") return { kind, everyHours: everyHours ?? 6 };
  return kind === "DAILY" ? { kind, time } : { kind, time, days: days ?? [] };
}

/** What is wrong with the form, or null. The API checks the rest. */
export function policyError(form: BackupPolicyInput): string | null {
  const { name, schedule, retention, targets } = form;
  if (!name.trim()) return "Enter a name.";
  if (schedule.kind !== "HOURLY" && !schedule.time) return "Enter a time.";
  if (schedule.kind === "WEEKLY" && !schedule.days?.length) return "Select at least one day.";
  if (retention.managedBy === "MUXON" && !KEEP.some(({ key }) => retention[key])) {
    return "Say how many backups to keep.";
  }
  return targets.length === 0 ? "Select a storage for at least one cluster." : null;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-3 border-t border-console-separator pt-4">
      <legend className="float-left mb-3 w-full text-sm font-semibold text-content">{title}</legend>
      <div className="clear-both space-y-3">{children}</div>
    </fieldset>
  );
}

const Note = ({ children, warning }: { children: ReactNode; warning?: boolean }) => (
  <p className={`text-sm ${warning ? "text-warning-700" : "text-console-muted"}`}>{children}</p>
);

/** The storage that one cluster uses, and what an administrator should know about it. */
function TargetFields({
  cluster,
  target,
  schedule,
  enabled,
  onChange,
}: {
  cluster: BackupCluster;
  target: BackupTarget | undefined;
  schedule: BackupSchedule;
  enabled: boolean;
  onChange: (target: BackupTarget | null) => void;
}) {
  const chosen = cluster.storages.find(({ name }) => name === target?.storage);
  const unusable = cluster.storages.filter(({ problem }) => problem);
  const zones = [...new Set(cluster.nodes.flatMap(({ timeZone }) => timeZone ?? []))];
  const sameTime = cluster.otherJobs.filter(
    ({ enabled: on, policySchedule }) =>
      on && policySchedule && startTogether(policySchedule, schedule)
  );
  const isKnown = !target || cluster.storages.some(({ name }) => name === target.storage);

  return (
    <div className="space-y-2 rounded-lg border border-panel p-3">
      <SelectField
        label={`Storage on ${cluster.name}`}
        value={target?.storage ?? ""}
        onChange={(storage) =>
          onChange(storage ? { ...target, clusterId: cluster.id, storage } : null)
        }
        options={[
          { value: "", label: "No backups on this cluster" },
          ...cluster.storages.map(({ name, type, freeBytes, problem }) => ({
            value: name,
            label: `${name} (${type}${freeBytes == null ? "" : `, ${formatBytes(freeBytes, 0)} free`})`,
            disabled: Boolean(problem),
          })),
          ...(isKnown ? [] : [{ value: target.storage, label: target.storage }]),
        ]}
      />
      {cluster.error && <Note warning>Proxmox did not answer: {cluster.error}</Note>}
      {unusable.map(({ name, problem }) => (
        <Note key={name}>
          {name} cannot be used: {problem}
        </Note>
      ))}
      {target && (
        <>
          {zones.length > 0 && (
            <Note>
              Times are in {zones.join(" and ")}, the time zone of{" "}
              {cluster.nodes.length === 1 ? "its node" : "its nodes"}.
            </Note>
          )}
          {cluster.warning && <Note warning>{cluster.warning}</Note>}
          {enabled && chosen && chosen.missingRights.length > 0 && (
            <div role="alert" className="text-sm text-error-600">
              Muxon may not manage backup jobs here. Missing in Proxmox:{" "}
              {chosen.missingRights.join(", ")}.{" "}
              <a
                href={RIGHTS_HELP}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline"
              >
                How to give Muxon this right
              </a>
            </div>
          )}
          {sameTime.length > 0 && (
            <Note warning>
              Starts at the same time as {sameTime.length === 1 ? "a job" : "jobs"} set up in
              Proxmox: {sameTime.map(({ id, comment }) => comment || id).join(", ")}.
            </Note>
          )}
          <TextField
            label={`Fleecing storage on ${cluster.name} (optional)`}
            value={target.fleecingStorage ?? ""}
            onChange={(value) => onChange({ ...target, fleecingStorage: value || null })}
            helperText="A fast local storage that keeps what a VM overwrites during a backup, so that a slow target does not slow the VM down."
          />
        </>
      )}
    </div>
  );
}

/** Adds or changes a backup policy. Mount it to open it. */
export function BackupPolicyModal({
  policy,
  initial,
  oldJob,
  clusters,
  onClose,
  onSaved,
}: {
  /** The policy to change, or null to add one. */
  policy: BackupPolicy | null;
  initial?: BackupPolicyInput;
  /** The job in Proxmox that a new policy starts from. */
  oldJob?: OtherJob;
  clusters: BackupCluster[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<BackupPolicyInput>(() => {
    if (!policy) return initial ?? NEW_POLICY;
    const { name, enabled, schedule, retention, daysAfterDeletion } = policy;
    const targets = policy.targets.map(({ clusterId, storage, fleecingStorage }) => ({
      clusterId,
      storage,
      fleecingStorage,
    }));
    return { name, enabled, schedule, retention, targets, daysAfterDeletion };
  });
  const change = (values: Partial<BackupPolicyInput>) => setForm((all) => ({ ...all, ...values }));
  const { schedule, retention } = form;
  const setSchedule = (values: Partial<BackupSchedule>) =>
    change({ schedule: { ...schedule, ...values } });
  const setKeep = (key: KeepKey, value: string) =>
    change({ retention: { ...retention, [key]: value === "" ? null : Number(value) } });

  const submit = async () => {
    const problem = policyError(form);
    if (problem) return problem;
    const kept: BackupRetention =
      retention.managedBy === "STORAGE" ? { managedBy: "STORAGE" } : retention;
    await saveBackupPolicy(policy?.id ?? null, {
      ...form,
      name: form.name.trim(),
      schedule: cleanSchedule(schedule),
      retention: kept,
    });
    onSaved();
  };

  return (
    <ActionDialog
      title={policy ? `Edit ${policy.name}` : "New backup policy"}
      submitLabel={policy ? "Save" : "Create policy"}
      size="lg"
      onSubmit={submit}
      onClose={onClose}
    >
      {oldJob && (
        <p role="status" className="rounded-lg bg-warning-50 px-3 py-2 text-sm text-warning-700">
          This starts from the job {oldJob.comment || oldJob.id}. Muxon does not change that job: it
          stays and keeps running until someone removes it in Proxmox. Until then, VMs with this
          policy are backed up twice.
          {!oldJob.policySchedule && " A policy cannot have its schedule, so choose one."}
        </p>
      )}
      <TextField label="Name" value={form.name} onChange={(name) => change({ name })} />
      <Checkbox
        label="Turned on"
        checked={form.enabled}
        onChange={(event) => change({ enabled: event.target.checked })}
      />

      <Section title="When">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="How often"
            value={schedule.kind}
            onChange={(kind) =>
              setSchedule({
                kind,
                everyHours: schedule.everyHours ?? 6,
                time: schedule.time ?? "02:00",
                days: schedule.days ?? ["SUNDAY"],
              })
            }
            options={[
              { value: "HOURLY", label: "Several times a day" },
              { value: "DAILY", label: "Every day" },
              { value: "WEEKLY", label: "On days of the week" },
            ]}
          />
          {schedule.kind === "HOURLY" ? (
            <SelectField
              label="Every"
              value={String(schedule.everyHours ?? 6)}
              onChange={(hours) => setSchedule({ everyHours: Number(hours) })}
              options={HOUR_STEPS.map((hours) => ({
                value: String(hours),
                label: hours === 1 ? "Hour" : `${hours} hours`,
              }))}
            />
          ) : (
            <label className="block text-sm font-medium text-content-secondary">
              Time
              <input
                type="time"
                value={schedule.time ?? ""}
                onChange={(event) => setSchedule({ time: event.target.value })}
                className="console-control mt-1.5 block h-9 w-full rounded-lg px-3 text-sm"
              />
            </label>
          )}
        </div>
        {schedule.kind === "WEEKLY" && (
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {WEEKDAYS.map(({ value, label }) => (
              <Checkbox
                key={value}
                size="sm"
                label={label}
                checked={schedule.days?.includes(value) ?? false}
                onChange={(event) =>
                  setSchedule({
                    days: event.target.checked
                      ? [...(schedule.days ?? []), value]
                      : schedule.days?.filter((day) => day !== value),
                  })
                }
              />
            ))}
          </div>
        )}
      </Section>

      <Section title="How long">
        <SelectField
          label="Who deletes old backups"
          value={retention.managedBy}
          onChange={(managedBy) =>
            change({
              retention:
                managedBy === "MUXON" && !KEEP.some(({ key }) => retention[key])
                  ? NEW_POLICY.retention
                  : { ...retention, managedBy },
            })
          }
          options={[
            { value: "MUXON", label: "Muxon, by the numbers below" },
            { value: "STORAGE", label: "The Proxmox Backup Server" },
          ]}
          helperText={
            retention.managedBy === "STORAGE"
              ? "Muxon deletes nothing there. Set up a prune job on the server, or its storage fills up."
              : "Scheduled backups only. Manual backups have an end date of their own."
          }
        />
        {retention.managedBy === "MUXON" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {KEEP.map(({ key, label }) => (
              <Input
                key={key}
                label={label}
                aria-label={label}
                type="number"
                min={1}
                placeholder="None"
                value={retention[key] ?? ""}
                onChange={(event) => setKeep(key, event.target.value)}
                fullWidth
              />
            ))}
          </div>
        )}
        <Input
          label="Days to keep the backups of a deleted VM"
          aria-label="Days to keep the backups of a deleted VM"
          type="number"
          min={0}
          value={form.daysAfterDeletion}
          onChange={(event) => change({ daysAfterDeletion: Number(event.target.value) })}
          disabled={retention.managedBy === "STORAGE"}
          fullWidth
        />
      </Section>

      <Section title="Where">
        {clusters.length === 0 && <Note>There is no Proxmox cluster yet.</Note>}
        {clusters.map((cluster) => (
          <TargetFields
            key={cluster.id}
            cluster={cluster}
            target={form.targets.find(({ clusterId }) => clusterId === cluster.id)}
            schedule={schedule}
            enabled={form.enabled}
            onChange={(target) =>
              change({
                targets: [
                  ...form.targets.filter(({ clusterId }) => clusterId !== cluster.id),
                  ...(target ? [target] : []),
                ],
              })
            }
          />
        ))}
      </Section>
    </ActionDialog>
  );
}
