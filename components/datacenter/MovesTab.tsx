"use client";

import { useCallback, useState } from "react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge, type BadgeProps } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Table, type Column } from "@/components/ui/organisms/table";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
import {
  cancelMove,
  describeRequester,
  fetchMoves,
  isMoveOpen,
  MOVE_STATES,
  type MoveState,
  type VmMove,
} from "@/lib/vm-moves";

const VARIANTS: Record<MoveState, BadgeProps["variant"]> = {
  WAITING: "warning",
  RUNNING: "info",
  DONE: "success",
  FAILED: "error",
  CANCELLED: "secondary",
};

/** The waiting, running and recent moves of the VMs of a datacenter. */
export function MovesTab({ datacenterId }: { datacenterId: string }) {
  const load = useCallback(() => fetchMoves(datacenterId), [datacenterId]);
  const { data: moves, error, reload } = useLoaded(load);
  const [cancelling, setCancelling] = useState<VmMove | null>(null);
  usePoll(reload, Boolean(moves?.some(({ state }) => state === "RUNNING")));

  const columns: Column<VmMove>[] = [
    {
      key: "vmName",
      header: "VM",
      sortable: true,
      cell: (move) => (
        <div>
          <p className="font-medium">{move.vmName ?? "Deleted VM"}</p>
          <p className="text-xs text-console-muted">{move.tenantName}</p>
        </div>
      ),
    },
    {
      key: "fromNode",
      header: "From",
      cell: (move) => move.fromNode?.name ?? "—",
    },
    { key: "toNode", header: "To", cell: (move) => move.toNode?.name ?? "—" },
    {
      key: "state",
      header: "State",
      sortable: true,
      cell: (move) => (
        <div>
          <Badge variant={VARIANTS[move.state]}>
            {move.cancelRequested && isMoveOpen(move) ? "Being cancelled" : MOVE_STATES[move.state]}
            {move.state === "RUNNING" && move.progressPercentage != null
              ? ` ${move.progressPercentage}%`
              : ""}
          </Badge>
          {move.error && (
            <p className="mt-1 max-w-md whitespace-normal text-xs text-console-muted">
              {move.error}
            </p>
          )}
        </div>
      ),
    },
    { key: "requestedBy", header: "Asked by", cell: describeRequester },
    {
      key: "createdAt",
      header: "Asked for",
      sortable: true,
      cell: (move) => formatDetailDate(move.createdAt),
    },
    { key: "endedAt", header: "Ended", cell: (move) => formatDetailDate(move.endedAt) },
    {
      key: "actions",
      header: "",
      cell: (move) =>
        isMoveOpen(move) && (
          <Button
            size="sm"
            variant="secondary"
            disabled={move.cancelRequested}
            aria-label={`Cancel the move of ${move.vmName}`}
            onClick={() => setCancelling(move)}
          >
            Cancel
          </Button>
        ),
    },
  ];

  return (
    <section aria-labelledby="vm-moves">
      <div className="mb-3">
        <h2 id="vm-moves" className="font-semibold text-content">
          Moves between servers
        </h2>
        <p className="text-sm text-console-muted">
          Waiting and running moves, and those of the last 90 days, also those that somebody made in
          the hypervisor. To move a VM, open it and choose “Move to another server”.
        </p>
      </div>
      {error && !moves ? (
        <LoadError what="moves" message={describeError(error)} onRetry={reload} />
      ) : (
        <Table
          columns={columns}
          data={moves ?? []}
          isLoading={!moves}
          getRowId={(move: VmMove) => move.id}
          itemLabel="moves"
          filterPlaceholder="Search moves"
          emptyMessage="No VM has been moved"
        />
      )}
      {cancelling && (
        <ActionDialog
          title={`Cancel the move of ${cancelling.vmName}?`}
          submitLabel="Cancel the move"
          size="sm"
          onSubmit={async () => {
            await cancelMove(datacenterId, cancelling.id);
            await reload();
          }}
          onClose={() => setCancelling(null)}
        >
          <p className="text-sm text-content">
            {cancelling.state === "RUNNING"
              ? "The VM goes on running on the server that it is on."
              : "The VM stays on its server, also when it is stopped."}
          </p>
        </ActionDialog>
      )}
    </section>
  );
}
