"use client";

import { useState } from "react";
import { ApprovalNotice, useApprovalNote } from "@/components/approvals/ApprovalNotice";
import { PluginNotes } from "@/components/approvals/PluginNotes";
import { HeldDialog } from "@/components/approvals/HeldDialog";
import { useEstimate } from "@/components/showback/useEstimate";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Modal } from "@/components/ui/molecules/modal";
import { resizeVm, type VmResizeBody } from "@/lib/api/vm";
import type { HeldRequest } from "@/lib/approvals";
import { vmEstimate } from "@/lib/showback";
import type { Vm } from "@/types/vm";

interface ResizeVmModalProps {
  vm: Vm;
  tenantId: string;
  onClose: () => void;
  /** Receives the ID of the job that resizes the VM. */
  onSuccess: (jobId: string) => void;
}

const toGb = (mb: number) => String(Math.round((mb / 1024) * 100) / 100);

/** Changes the CPUs, memory and disk sizes of a VM. Disks can only grow. */
export function ResizeVmModal({ vm, tenantId, onClose, onSuccess }: ResizeVmModalProps) {
  const compute = vm.spec?.compute;
  const disks = (vm.spec?.storage?.disks ?? []).map((disk, index) => ({
    slot: disk.slot ?? index,
    sizeMb: disk.sizeMb,
    storageClass: disk.storageClass ?? vm.spec?.storage?.vmStorageClass ?? undefined,
    fixed: Boolean(disk.fixed),
  }));
  const running = vm.status === "ACTIVE";

  const [cpus, setCpus] = useState(String(compute?.cpus ?? ""));
  const [memory, setMemory] = useState(String(compute?.memorySizeMb ?? ""));
  const [sizes, setSizes] = useState(() => disks.map((disk) => toGb(disk.sizeMb)));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [held, setHeld] = useState<HeldRequest | null>(null);

  // A field left as it was shows a rounded size, so compare the text and not the number.
  const grown = disks.flatMap((disk, index) =>
    sizes[index] === toGb(disk.sizeMb)
      ? []
      : [{ slot: disk.slot, sizeMb: Math.round(Number(sizes[index]) * 1024), from: disk.sizeMb }]
  );
  const body: VmResizeBody = {};
  if (Number(cpus) !== compute?.cpus) body.cpus = Number(cpus);
  if (Number(memory) !== compute?.memorySizeMb) body.memorySizeMb = Number(memory);
  if (grown.length > 0) body.disks = grown.map(({ slot, sizeMb }) => ({ slot, sizeMb }));

  const whole = (value: number | undefined, min: number) =>
    value === undefined || (Number.isInteger(value) && value >= min);
  const problem = !whole(body.cpus, 1)
    ? "Enter a whole number of vCPUs."
    : !whole(body.memorySizeMb, 128)
      ? "Enter at least 128 MB of memory."
      : grown.some((disk) => !(disk.sizeMb >= disk.from))
        ? "Disks cannot be made smaller."
        : null;
  const changed = Object.keys(body).length > 0;

  const estimate = useEstimate(
    changed && !problem
      ? vmEstimate(tenantId, [
          {
            vmId: vm.id,
            cpus: body.cpus ?? compute?.cpus ?? 1,
            memoryMb: body.memorySizeMb ?? compute?.memorySizeMb ?? 1,
            disks: disks.map(({ slot, sizeMb, storageClass }) => ({
              sizeMb: grown.find((disk) => disk.slot === slot)?.sizeMb ?? sizeMb,
              storageClass,
            })),
          },
        ])
      : null
  );
  const approval = useApprovalNote(estimate?.approval);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const answer = await resizeVm(tenantId, vm.id, { ...body, approvalNote: approval.note });
      if (answer.approval) {
        setHeld(answer.approval);
        return;
      }
      onSuccess(answer.operation_id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resize failed");
      setSubmitting(false);
    }
  };

  if (held) return <HeldDialog held={held} onClose={onClose} />;

  return (
    <Modal isOpen onClose={onClose} title={`Resize — ${vm.name}`} size="md">
      <div className="space-y-4">
        {(error ?? problem) && (
          <p role="alert" className="text-sm text-error-600">
            {error ?? problem}
          </p>
        )}
        {running && (
          <p className="text-sm text-console-muted">
            The VM is running, so only its disks can grow. Stop it to change vCPUs or memory.
          </p>
        )}
        <Input
          label="vCPUs"
          type="number"
          min={1}
          value={cpus}
          disabled={running}
          onChange={(e) => setCpus(e.target.value)}
          fullWidth
        />
        <Input
          label="Memory (MB)"
          type="number"
          min={128}
          step={512}
          value={memory}
          disabled={running}
          onChange={(e) => setMemory(e.target.value)}
          fullWidth
        />
        {disks.map((disk, index) => (
          <Input
            key={disk.slot}
            label={`${index === 0 ? "Boot disk" : `Disk ${disk.slot}`} (GB)`}
            type="number"
            min={Number(toGb(disk.sizeMb))}
            value={sizes[index]}
            disabled={disk.fixed}
            helperText={disk.fixed ? "Can only be changed on the hypervisor" : undefined}
            onChange={(e) =>
              setSizes((previous) => previous.map((v, i) => (i === index ? e.target.value : v)))
            }
            fullWidth
          />
        ))}
        {grown.length > 0 && (
          <p className="text-sm text-console-muted">
            The partitions inside the VM may need to be extended to use the new space.
          </p>
        )}
        <PluginNotes preview={estimate?.preview} failed={estimate?.previewFailed} />
        <ApprovalNotice
          forecast={estimate?.approval}
          note={approval.text}
          onNoteChange={approval.setText}
          disabled={submitting}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={!changed || Boolean(problem)}
            isLoading={submitting}
          >
            {approval.isNeeded ? "Request approval" : "Resize"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
