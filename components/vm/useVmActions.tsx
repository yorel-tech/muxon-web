"use client";

import { useState, type ReactNode } from "react";
import type { DropdownOption } from "@/components/ui/molecules/dropdown";
import { VmConsoleModal } from "@/components/ui/organisms/vm-console-modal";
import { AttachIsoModal } from "@/components/vm/AttachIsoModal";
import { ExpiryModal } from "@/components/vm/ExpiryModal";
import { vmPath } from "@/lib/lease";
import { PublishTemplateModal } from "@/components/vm/PublishTemplateModal";
import { ResizeVmModal } from "@/components/vm/ResizeVmModal";
import { TakeSnapshotModal } from "@/components/vm/TakeSnapshotModal";
import { detachInstallIso } from "@/lib/api/vm";
import { useCapabilities } from "@/lib/capabilities-context";
import { useVmTasks } from "@/lib/vm-tasks-context";
import type { Vm } from "@/types/vm";

interface VmActions {
  /** Actions the user may take on the VM now. Those that change it are off while it is busy. */
  optionsFor: (vm: Vm) => DropdownOption[];
  /** Dialogs of the actions, to be rendered once on the page. */
  dialogs: ReactNode;
}

/** The actions on a VM, shared by the VM list and the VM's own page. */
export function useVmActions(tenantId: string | null, onStarted: () => void): VmActions {
  const { can } = useCapabilities();
  const { follow, reportRefused } = useVmTasks();
  const [attachIsoVm, setAttachIsoVm] = useState<Vm | null>(null);
  const [publishVm, setPublishVm] = useState<Vm | null>(null);
  const [expiryVm, setExpiryVm] = useState<Vm | null>(null);
  const [consoleVm, setConsoleVm] = useState<Vm | null>(null);
  const [resizeVmTarget, setResizeVmTarget] = useState<Vm | null>(null);
  const [snapshotVm, setSnapshotVm] = useState<Vm | null>(null);

  const followJob = (vm: Vm, jobType: string, jobId: string) => {
    follow({ jobId, jobType, vmId: vm.id, vmName: vm.name });
    onStarted();
  };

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
    const isBusy = Boolean(vm.current_task);
    if (vm.status === "ACTIVE" && can("vm", "consoleAccess")) {
      options.push(
        { label: "View console", onClick: () => setConsoleVm(vm) },
        { label: "Open console in new tab", onClick: () => openConsoleInNewTab(vm) }
      );
    }
    const isSettled = vm.status === "ACTIVE" || vm.status === "STOPPED";
    if (isSettled && can("vm", "resize")) {
      options.push({ label: "Resize", disabled: isBusy, onClick: () => setResizeVmTarget(vm) });
    }
    if (isSettled && can("vm", "snapshot")) {
      options.push({ label: "Take snapshot", disabled: isBusy, onClick: () => setSnapshotVm(vm) });
    }
    if (can("vm", "attachIso")) {
      options.push({ label: "Attach ISO", disabled: isBusy, onClick: () => setAttachIsoVm(vm) });
      if (vm.install_iso_content_item_id) {
        options.push({
          label: "Eject install ISO",
          disabled: isBusy,
          onClick: () => void ejectInstallIso(vm),
        });
      }
    }
    if (can("vm", "publishTemplate")) {
      options.push({
        label: "Publish as template",
        disabled: isBusy,
        onClick: () => setPublishVm(vm),
      });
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

  return { optionsFor, dialogs };
}
