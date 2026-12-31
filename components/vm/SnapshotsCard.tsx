"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { deleteVmSnapshot, revertVmSnapshot } from "@/lib/api/vm";
import { useCapabilities } from "@/lib/capabilities-context";
import { formatMb } from "@/lib/vm";
import { closedReason } from "@/lib/vm-actions";
import { useVmTasks } from "@/lib/vm-tasks-context";
import type { Vm, VmSnapshot } from "@/types/vm";

interface SnapshotsCardProps {
  vm: Vm;
  tenantId: string;
  /** Null until the list has loaded. */
  snapshots: VmSnapshot[] | null;
  error: unknown;
  onRetry: () => void;
  onStarted: () => void;
}

type Action = "revert" | "delete";

const STATUS: Record<VmSnapshot["status"], string> = {
  CREATING: "Being taken",
  AVAILABLE: "Available",
  DELETING: "Being deleted",
  REVERTING: "Reverting",
  ERROR: "Failed",
};

export function SnapshotsCard({
  vm,
  tenantId,
  snapshots,
  error,
  onRetry,
  onStarted,
}: SnapshotsCardProps) {
  const { can } = useCapabilities();
  const { follow, reportRefused } = useVmTasks();
  const [confirm, setConfirm] = useState<{ action: Action; snapshot: VmSnapshot } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const canChange = can("vm", "snapshot");
  const closed = closedReason(vm, "SNAPSHOTS");
  const isOff = Boolean(vm.current_task || closed);
  const canRevert = ["ACTIVE", "STOPPED", "ERROR"].includes(vm.status);

  const run = async () => {
    if (!confirm) return;
    const { action, snapshot } = confirm;
    const jobType = action === "revert" ? "VM_SNAPSHOT_REVERT" : "VM_SNAPSHOT_DELETE";
    const target = { jobType, vmId: vm.id, vmName: vm.name };
    setSubmitting(true);
    try {
      const call = action === "revert" ? revertVmSnapshot : deleteVmSnapshot;
      const { operation_id } = await call(tenantId, vm.id, snapshot.id);
      follow({ ...target, jobId: operation_id });
      onStarted();
    } catch (e) {
      reportRefused(target, e);
    } finally {
      setSubmitting(false);
      setConfirm(null);
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Snapshots</CardTitle>
      </CardHeader>
      <CardContent className="py-2">
        {!snapshots ? (
          error ? (
            <LoadError
              what="snapshots"
              message={error instanceof Error ? error.message : "Unknown error"}
              onRetry={onRetry}
            />
          ) : (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
            </div>
          )
        ) : snapshots.length === 0 ? (
          <p className="py-8 text-center text-sm text-console-muted">No snapshots of this VM yet</p>
        ) : (
          <ul className="divide-y divide-console-separator">
            {snapshots.map((snapshot) => (
              <li
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="break-all text-sm font-medium text-content">{snapshot.name}</p>
                  {snapshot.description && (
                    <p className="break-all text-sm text-content-secondary">
                      {snapshot.description}
                    </p>
                  )}
                  <p className="text-sm text-console-muted">
                    {[
                      formatDetailDate(snapshot.created_at),
                      STATUS[snapshot.status],
                      snapshot.cpus ? `${snapshot.cpus} vCPU` : null,
                      snapshot.memorySizeMb ? formatMb(snapshot.memorySizeMb) : null,
                      snapshot.include_memory ? "with memory" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {canChange && (
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Revert to ${snapshot.name}`}
                      title={closed}
                      disabled={isOff || !canRevert || snapshot.status !== "AVAILABLE"}
                      onClick={() => setConfirm({ action: "revert", snapshot })}
                    >
                      Revert
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Delete ${snapshot.name}`}
                      title={closed}
                      disabled={isOff}
                      onClick={() => setConfirm({ action: "delete", snapshot })}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {confirm && (
        <Modal
          isOpen
          onClose={() => setConfirm(null)}
          title={
            confirm.action === "revert"
              ? `Revert to ${confirm.snapshot.name}?`
              : `Delete ${confirm.snapshot.name}?`
          }
          size="sm"
        >
          <p className="text-sm text-content">
            {confirm.action === "delete"
              ? "The snapshot is removed for good. The VM itself does not change."
              : confirm.snapshot.include_memory
                ? "The VM goes back to how it was then, and runs. Everything since is lost."
                : "The VM goes back to how it was then, and is left stopped. Everything since is lost."}
          </p>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void run()} isLoading={submitting}>
              {confirm.action === "revert" ? "Revert" : "Delete"}
            </Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
