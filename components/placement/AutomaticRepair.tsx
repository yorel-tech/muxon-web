"use client";

import { useCallback, useState } from "react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { describeError } from "@/lib/networking";
import {
  describeRepair,
  fetchRepair,
  pauseEnd,
  PAUSES,
  saveRepair,
  settingsOf,
  type RepairSettings,
  type RepairState,
  type RepairStatus,
} from "@/lib/repair";
import { useLoaded } from "@/lib/use-loaded";

const BADGES: Record<RepairState, { text: string; variant: "success" | "warning" | "info" }> = {
  ON: { text: "On", variant: "success" },
  OFF: { text: "Off", variant: "info" },
  PAUSED: { text: "Paused", variant: "warning" },
  STOPPED_AFTER_FAILURES: { text: "Stopped", variant: "warning" },
  LICENSE: { text: "Stopped", variant: "warning" },
};

/** Whether Muxon repairs broken rules of the datacenter by itself. Enterprise only. */
export function AutomaticRepair({
  datacenterId,
  canChange,
}: {
  datacenterId: string;
  canChange: boolean;
}) {
  const load = useCallback(() => fetchRepair(datacenterId), [datacenterId]);
  const { data, error, reload } = useLoaded(load);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /** The change that the state asks for, with one click. */
  const quick = (status: RepairStatus): [string, Partial<RepairSettings>] | null => {
    if (status.state === "OFF") return ["Turn on", { automatic: true }];
    if (status.state === "PAUSED") return ["End the pause", { pausedUntil: null }];
    if (status.state === "STOPPED_AFTER_FAILURES") return ["Start again", {}];
    return null;
  };

  const change = async (settings: RepairSettings) => {
    setProblem(null);
    try {
      await saveRepair(datacenterId, settings);
      await reload();
    } catch (cause) {
      setProblem(describeError(cause));
    }
  };

  const action = data && canChange ? quick(data) : null;

  return (
    <section aria-label="Automatic repair">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-content">
            Automatic repair
            {data && <Badge variant={BADGES[data.state].variant}>{BADGES[data.state].text}</Badge>}
          </h2>
          {data && (
            <p className="text-sm text-console-muted">{describeRepair(data, formatDetailDate)}</p>
          )}
        </div>
        {data && canChange && data.state !== "LICENSE" && (
          <div className="flex gap-2">
            {action && (
              <Button size="sm" onClick={() => change({ ...settingsOf(data), ...action[1] })}>
                {action[0]}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
              Repair settings
            </Button>
          </div>
        )}
      </div>
      {!data && Boolean(error) && (
        <LoadError what="automatic repair" message={describeError(error)} onRetry={reload} />
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-error-600">
          {problem}
        </p>
      )}
      {editing && data && (
        <RepairDialog
          status={data}
          onSave={async (settings) => {
            await saveRepair(datacenterId, settings);
            await reload();
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  );
}

function RepairDialog({
  status,
  onSave,
  onClose,
}: {
  status: RepairStatus;
  onSave: (settings: RepairSettings) => Promise<void>;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState(settingsOf(status));
  const [pause, setPause] = useState(status.pausedUntil ? "keep" : "");
  const box = (key: "automatic" | "preferences" | "copyLocalDisks", label: string) => (
    <Checkbox
      label={label}
      checked={settings[key]}
      onChange={(event) => setSettings({ ...settings, [key]: event.target.checked })}
    />
  );

  return (
    <ActionDialog
      title="Automatic repair"
      submitLabel="Save"
      onSubmit={() =>
        onSave({ ...settings, pausedUntil: pauseEnd(pause, status.pausedUntil, new Date()) })
      }
      onClose={onClose}
    >
      {box("automatic", "Repair broken rules without being asked")}
      {box("preferences", "Also repair rules that hold when possible")}
      {box("copyLocalDisks", "Copy local disks to another server")}
      <p className="text-sm text-console-muted">
        Copying a disk takes a while and loads the network.
      </p>
      <SelectField
        label="Pause"
        value={pause}
        onChange={setPause}
        options={[
          { value: "", label: "Not paused" },
          ...(status.pausedUntil
            ? [
                {
                  value: "keep",
                  label: `Paused until ${formatDetailDate(status.pausedUntil)}`,
                },
              ]
            : []),
          ...PAUSES,
        ]}
      />
    </ActionDialog>
  );
}
