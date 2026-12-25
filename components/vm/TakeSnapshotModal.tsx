"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Modal } from "@/components/ui/molecules/modal";
import { createVmSnapshot } from "@/lib/api/vm";
import type { Vm } from "@/types/vm";

interface TakeSnapshotModalProps {
  vm: Vm;
  tenantId: string;
  onClose: () => void;
  /** Receives the ID of the job that takes the snapshot. */
  onSuccess: (jobId: string) => void;
}

export function TakeSnapshotModal({ vm, tenantId, onClose, onSuccess }: TakeSnapshotModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [includeMemory, setIncludeMemory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const { operation_id } = await createVmSnapshot(tenantId, vm.id, {
        name: name.trim(),
        description: description.trim() || undefined,
        include_memory: includeMemory,
      });
      onSuccess(operation_id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Snapshot failed");
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Take snapshot — ${vm.name}`} size="md">
      <div className="space-y-4">
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} fullWidth />
        <Input
          label="Description (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          fullWidth
        />
        {vm.status === "ACTIVE" && (
          <label className="flex items-start gap-3 text-sm text-content">
            <input
              type="checkbox"
              className="mt-1"
              checked={includeMemory}
              onChange={(e) => setIncludeMemory(e.target.checked)}
            />
            <span>
              Include memory
              <span className="block text-console-muted">
                A revert then brings the VM back running, as it is now.
              </span>
            </span>
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={!name.trim() || name.trim().length > 64}
            isLoading={submitting}
          >
            Take snapshot
          </Button>
        </div>
      </div>
    </Modal>
  );
}
