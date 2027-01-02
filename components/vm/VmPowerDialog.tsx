"use client";

import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import type { VmPowerAction } from "@/lib/vm-power";
import { isMoving } from "@/lib/vm-moves";
import type { Vm } from "@/types/vm";

/** Start is not here, because it interrupts nothing and needs no confirmation. */
export type ConfirmedPowerAction = Exclude<VmPowerAction, "start">;

const TEXTS: Record<ConfirmedPowerAction, { verb: string; consequence: string }> = {
  stop: {
    verb: "Stop",
    consequence:
      "Everything that runs on the VM ends, and unsaved work can be lost. The VM keeps its disks, and you can start it again.",
  },
  restart: {
    verb: "Restart",
    consequence:
      "Everything that runs on the VM is interrupted, and unsaved work can be lost. The VM keeps its disks.",
  },
  delete: {
    verb: "Delete",
    consequence:
      "The VM is stopped if it runs, and removed with all its disks and snapshots. This cannot be undone.",
  },
};

interface VmPowerDialogProps {
  vm: Vm;
  action: ConfirmedPowerAction;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/** Says what an action on a VM ends or deletes before it is done. */
export function VmPowerDialog({ vm, action, onConfirm, onClose }: VmPowerDialogProps) {
  const { verb, consequence } = TEXTS[action];
  return (
    <ActionDialog
      title={`${verb} ${vm.name}?`}
      submitLabel={`${verb} VM`}
      danger={action === "delete"}
      size="sm"
      onSubmit={onConfirm}
      onClose={onClose}
    >
      <p className="text-sm text-content">{consequence}</p>
      {isMoving(vm) && (
        <p className="text-sm text-content">
          The VM is moving to another server. The move is cancelled first.
        </p>
      )}
    </ActionDialog>
  );
}
