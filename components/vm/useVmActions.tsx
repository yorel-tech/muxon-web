"use client";

import { useState, type ReactNode } from "react";
import type { DropdownOption } from "@/components/ui/molecules/dropdown";
import { VmConsoleModal } from "@/components/ui/organisms/vm-console-modal";
import { AttachIsoModal } from "@/components/vm/AttachIsoModal";
import { ExpiryModal } from "@/components/vm/ExpiryModal";
import { MoveVmDialog } from "@/components/vm/MoveVmDialog";
import { vmPath } from "@/lib/lease";
import { PublishTemplateModal } from "@/components/vm/PublishTemplateModal";
import { ResizeVmModal } from "@/components/vm/ResizeVmModal";
import { TakeSnapshotModal } from "@/components/vm/TakeSnapshotModal";
import { VmPowerDialog, type ConfirmedPowerAction } from "@/components/vm/VmPowerDialog";
import { detachInstallIso, runVmPowerAction } from "@/lib/api/vm";
import { useCapabilities } from "@/lib/capabilities-context";
import { POWER_JOB_TYPES, powerActions, type VmPowerAction } from "@/lib/vm-power";
import { closedReason } from "@/lib/vm-actions";
import { isMoving } from "@/lib/vm-moves";
import { useVmTasks } from "@/lib/vm-tasks-context";
import type { Vm, VmAction } from "@/types/vm";

const POWER_LABELS: Record<VmPowerAction, string> = {
  start: "Start",
  stop: "Stop",
  restart: "Restart",
  delete: "Delete",
};

/** Turns an option off when the blueprint of the VM does not allow it. */
const unlessClosed = (vm: Vm, action: VmAction, option: DropdownOption): DropdownOption => {
  const reason = closedReason(vm, action);
  return reason ? { ...option, disabled: true, description: reason } : option;
};

interface VmActions {
  /**
   * Start, stop, restart and delete, as far as they fit the VM now. Off while it is busy, but not
   * while it moves to another server.
   */
  powerOptionsFor: (vm: Vm) => DropdownOption[];
  /** The other actions the user may take on the VM now. Those that change it are off while it is busy. */
  optionsFor: (vm: Vm) => DropdownOption[];
  /** Dialogs of the actions, to be rendered once on the page. */
  dialogs: ReactNode;
}

/** The actions on a VM, shared by the VM list and the VM's own page. */
export function useVmActions(
  tenantId: string | null,
  onStarted: () => void | Promise<void>
): VmActions {
  const { can } = useCapabilities();
  const { follow, reportRefused } = useVmTasks();
  const [attachIsoVm, setAttachIsoVm] = useState<Vm | null>(null);
  const [publishVm, setPublishVm] = useState<Vm | null>(null);
  const [expiryVm, setExpiryVm] = useState<Vm | null>(null);
  const [consoleVm, setConsoleVm] = useState<Vm | null>(null);
  const [resizeVmTarget, setResizeVmTarget] = useState<Vm | null>(null);
  const [snapshotVm, setSnapshotVm] = useState<Vm | null>(null);
  const [movingVm, setMovingVm] = useState<Vm | null>(null);

  const [powerDialog, setPowerDialog] = useState<{ vm: Vm; action: ConfirmedPowerAction } | null>(
    null
  );
  /** The VM being started, until the page shows it as busy. */
  const [startingId, setStartingId] = useState<string | null>(null);

  const followJob = (vm: Vm, jobType: string, jobId: string) => {
    follow({ jobId, jobType, vmId: vm.id, vmName: vm.name });
    return onStarted();
  };

  const runPowerAction = async (vm: Vm, action: VmPowerAction) => {
    if (!tenantId) return;
    const jobType = POWER_JOB_TYPES[action];
    try {
      const { operation_id } = await runVmPowerAction(tenantId, vm.id, action);
      await followJob(vm, jobType, operation_id);
    } catch (error) {
      reportRefused({ jobType, vmId: vm.id, vmName: vm.name }, error);
    }
  };

  const start = async (vm: Vm) => {
    setStartingId(vm.id);
    await runPowerAction(vm, "start");
    setStartingId(null);
  };

  const powerOptionsFor = (vm: Vm): DropdownOption[] =>
    powerActions(vm, can).map((action) => {
      const option: DropdownOption = {
        label: POWER_LABELS[action],
        variant: action === "delete" ? "danger" : "default",
        disabled: (Boolean(vm.current_task) && !isMoving(vm)) || startingId === vm.id,
        onClick: () => (action === "start" ? void start(vm) : setPowerDialog({ vm, action })),
      };
      return action === "delete" ? unlessClosed(vm, "DELETE", option) : option;
    });

  const ejectInstallIso = async (vm: Vm) => {
    if (!tenantId) return;
    const jobType = "VM_DETACH_ISO";
    try {
      const { operation_id } = await detachInstallIso(tenantId, vm.id);
      followJob(vm, jobType, operation_id);
    } catch (error) {
      reportRefused({ jobType, vmId: vm.id, vmName: vm.name }, error);
    }
  };

  const openConsoleInNewTab = (vm: Vm) => {
    const url = `/tenant/vms/${vm.id}/console?name=${encodeURIComponent(vm.name)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const optionsFor = (vm: Vm): DropdownOption[] => {
    const options: DropdownOption[] = [];
    if (vm.status === "DELETED") return options;
    const isBusy = Boolean(vm.current_task);
    const add = (action: VmAction, label: string, onClick: () => void) =>
      options.push(unlessClosed(vm, action, { label, disabled: isBusy, onClick }));
    if (vm.status === "ACTIVE" && can("vm", "consoleAccess")) {
      options.push(
        { label: "View console", onClick: () => setConsoleVm(vm) },
        { label: "Open console in new tab", onClick: () => openConsoleInNewTab(vm) }
      );
    }
    const isSettled = vm.status === "ACTIVE" || vm.status === "STOPPED";
    if (isSettled && can("vm", "resize")) {
      add("RESIZE", "Resize", () => setResizeVmTarget(vm));
    }
    if (isSettled && can("vm", "snapshot")) {
      add("SNAPSHOTS", "Take snapshot", () => setSnapshotVm(vm));
    }
    if (isSettled && can("placement", "moveVms")) {
      options.push({
        label: "Move to another server",
        disabled: isBusy,
        onClick: () => setMovingVm(vm),
      });
    }
    if (can("vm", "attachIso")) {
      add("ISO", "Attach ISO", () => setAttachIsoVm(vm));
      if (vm.install_iso_content_item_id) {
        add("ISO", "Eject install ISO", () => void ejectInstallIso(vm));
      }
    }
    if (can("vm", "publishTemplate")) {
      add("PUBLISH_TEMPLATE", "Publish as template", () => setPublishVm(vm));
    }
    // A VM that follows its stack has no date of its own to change.
    if (can("vm", "stop") && vm.lease?.source !== "STACK") {
      options.push({
        label: vm.lease ? "Change expiry date" : "Set expiry date",
        onClick: () => setExpiryVm(vm),
      });
    }
    return options;
  };

  const dialogs = tenantId && (
    <>
      {powerDialog && (
        <VmPowerDialog
          {...powerDialog}
          onClose={() => setPowerDialog(null)}
          onConfirm={() => runPowerAction(powerDialog.vm, powerDialog.action)}
        />
      )}
      {attachIsoVm && (
        <AttachIsoModal
          isOpen
          onClose={() => setAttachIsoVm(null)}
          tenantId={tenantId}
          vmId={attachIsoVm.id}
          vmName={attachIsoVm.name}
          onSuccess={(jobId) => followJob(attachIsoVm, "VM_ATTACH_ISO", jobId)}
        />
      )}
      {resizeVmTarget && (
        <ResizeVmModal
          vm={resizeVmTarget}
          tenantId={tenantId}
          onClose={() => setResizeVmTarget(null)}
          onSuccess={(jobId) => followJob(resizeVmTarget, "VM_RESIZE", jobId)}
        />
      )}
      {snapshotVm && (
        <TakeSnapshotModal
          vm={snapshotVm}
          tenantId={tenantId}
          onClose={() => setSnapshotVm(null)}
          onSuccess={(jobId) => followJob(snapshotVm, "VM_SNAPSHOT", jobId)}
        />
      )}
      {movingVm && (
        <MoveVmDialog
          vm={movingVm}
          tenantId={tenantId}
          onClose={() => setMovingVm(null)}
          onMoving={({ jobId }) => (jobId ? followJob(movingVm, "VM_MIGRATE", jobId) : onStarted())}
        />
      )}
      {publishVm && (
        <PublishTemplateModal
          isOpen
          onClose={() => setPublishVm(null)}
          tenantId={tenantId}
          vmId={publishVm.id}
          vmName={publishVm.name}
          onSuccess={(jobId) => followJob(publishVm, "VM_PUBLISH_TEMPLATE", jobId)}
        />
      )}
      {expiryVm && (
        <ExpiryModal
          tenantId={tenantId}
          kind="VM"
          name={expiryVm.name}
          path={vmPath(tenantId, expiryVm.id)}
          lease={expiryVm.lease}
          onClose={() => setExpiryVm(null)}
          onSaved={onStarted}
        />
      )}
      {consoleVm && (
        <VmConsoleModal
          isOpen
          onClose={() => setConsoleVm(null)}
          tenantId={tenantId}
          vmId={consoleVm.id}
          vmName={consoleVm.name}
        />
      )}
    </>
  );

  return { powerOptionsFor, optionsFor, dialogs };
}
