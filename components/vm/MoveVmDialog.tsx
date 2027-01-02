"use client";

import { useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import {
  describeCopy,
  fetchDatacenterIdOfVm,
  fetchMoveTargets,
  moveVm,
  suggestedTarget,
  type MoveTarget,
  type VmMove,
} from "@/lib/vm-moves";
import type { Vm } from "@/types/vm";

function Choice({
  name,
  label,
  notes = [],
  checked,
  disabled = false,
  onChoose,
}: {
  name: string;
  label: string;
  notes?: string[];
  checked: boolean;
  disabled?: boolean;
  onChoose: () => void;
}) {
  return (
    <label className={`flex items-start gap-3 text-sm ${disabled ? "" : "cursor-pointer"}`}>
      <input
        type="radio"
        name={name}
        className="mt-1"
        checked={checked}
        disabled={disabled}
        onChange={onChoose}
      />
      <span>
        <span className={`font-medium ${disabled ? "text-console-muted" : "text-content"}`}>
          {label}
        </span>
        {notes.map((note) => (
          <span key={note} className="block text-console-muted">
            {note}
          </span>
        ))}
      </span>
    </label>
  );
}

/** Moves a VM to another server of its datacenter. For system administrators. */
export function MoveVmDialog({
  vm,
  tenantId,
  onMoving,
  onClose,
}: {
  vm: Vm;
  tenantId: string;
  onMoving: (move: VmMove) => void | Promise<void>;
  onClose: () => void;
}) {
  const grantId = vm.tenant_datacenter_grant_id;
  const load = useCallback(async () => {
    const datacenterId = await fetchDatacenterIdOfVm(tenantId, {
      tenant_datacenter_grant_id: grantId,
    });
    return { datacenterId, ...(await fetchMoveTargets(datacenterId, vm.id)) };
  }, [tenantId, grantId, vm.id]);
  const { data, error } = useLoaded(load);
  const [chosen, setChosen] = useState<string | null>(null);
  const [waits, setWaits] = useState(false);

  const canMove = data != null && data.state !== "NEVER";
  const targetId = chosen ?? (data ? suggestedTarget(data) : "");
  const onlyWhenStopped = data?.state === "WHEN_STOPPED";
  const whenStopped = onlyWhenStopped || waits;
  const notesOf = ({ reasons, brokenPreferences }: MoveTarget) => [
    ...reasons,
    ...brokenPreferences.map((name) => `Preference not met there: ${name}`),
  ];

  return (
    <ActionDialog
      title={`Move ${vm.name} to another server`}
      submitLabel={whenStopped ? "Move when stopped" : "Move now"}
      submitDisabled={!canMove || !targetId}
      onSubmit={async () => {
        const move = await moveVm(data!.datacenterId, {
          vmId: vm.id,
          targetNodeId: targetId,
          when: whenStopped ? "WHEN_STOPPED" : "NOW",
        });
        await onMoving(move);
      }}
      onClose={onClose}
    >
      {error != null ? (
        <p role="alert" className="text-sm text-error-600">
          {describeError(error)}
        </p>
      ) : !data ? (
        <p role="status" className="flex items-center gap-2 text-sm text-console-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Asking the hypervisor where the VM can go
        </p>
      ) : !canMove ? (
        <div className="text-sm text-content">
          <p className="font-medium">This VM cannot move now.</p>
          {data.reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </div>
      ) : (
        <>
          {data.currentNode?.name && (
            <p className="text-sm text-console-muted">It is on {data.currentNode.name} now.</p>
          )}
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium text-content">New server</legend>
            {data.targets.map((target) => (
              <Choice
                key={target.node.id}
                name="target"
                label={`${target.node.name ?? target.node.id}${
                  target.node.id === data.recommendedNodeId ? " (recommended)" : ""
                }`}
                notes={notesOf(target)}
                checked={targetId === target.node.id}
                disabled={target.reasons.length > 0}
                onChoose={() => setChosen(target.node.id)}
              />
            ))}
            {data.targets.length === 0 && (
              <p className="text-sm text-console-muted">The datacenter has no other server.</p>
            )}
          </fieldset>
          {onlyWhenStopped ? (
            <div className="text-sm text-content">
              <p className="font-medium">It moves when it is next stopped.</p>
              {data.reasons.map((reason) => (
                <p key={reason}>{reason}</p>
              ))}
              <p className="text-console-muted">Muxon does not stop it for the move.</p>
            </div>
          ) : (
            vm.status === "ACTIVE" && (
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-content">When</legend>
                <Choice
                  name="when"
                  label="Now, while it runs"
                  notes={["The VM pauses for a moment at the end of the move."]}
                  checked={!waits}
                  onChoose={() => setWaits(false)}
                />
                <Choice
                  name="when"
                  label="When it is next stopped"
                  notes={["Muxon does not stop it for the move."]}
                  checked={waits}
                  onChoose={() => setWaits(true)}
                />
              </fieldset>
            )
          )}
          <p className="text-sm text-console-muted">{describeCopy(data.localDiskBytes)}</p>
        </>
      )}
    </ActionDialog>
  );
}
