"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Modal } from "@/components/ui/molecules/modal";
import { releaseVm, type AdoptedVm } from "@/lib/api/vm-adoption";

export interface ReleaseVmModalProps {
  datacenterId: string;
  vm: AdoptedVm;
  onClose: () => void;
  onReleased: () => void;
}

/** Asks before an adopted VM leaves Muxon. */
export function ReleaseVmModal({ datacenterId, vm, onClose, onReleased }: ReleaseVmModalProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRelease = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await releaseVm(datacenterId, vm.id);
      onReleased();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to release the VM");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={isSaving ? () => {} : onClose} title={`Release ${vm.name}?`} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-content-secondary">
          Muxon stops managing this VM and {vm.tenantName ?? "the tenant"} no longer sees it. The VM
          and its disks stay on Proxmox as they are.
        </p>
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleRelease} isLoading={isSaving} disabled={isSaving}>
            Release VM
          </Button>
        </div>
      </div>
    </Modal>
  );
}
