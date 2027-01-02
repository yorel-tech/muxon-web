"use client";

import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { datacenterNetworkApi } from "@/lib/api/networking";
import { describeRange } from "@/lib/public-addresses";
import type { PublicIpAssignment } from "@/types/networking";

export function RemoveAssignmentDialog({
  assignment,
  onClose,
  onDone,
}: {
  assignment: PublicIpAssignment;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  return (
    <ActionDialog
      title={`Take addresses back from ${assignment.tenantName}?`}
      submitLabel="Take back"
      danger
      onClose={onClose}
      onSubmit={async () => {
        await datacenterNetworkApi(assignment.datacenterId).removeAssignment(
          assignment.poolId,
          assignment.id
        );
        await onDone();
      }}
    >
      <p className="text-sm text-content">
        The tenant can no longer use{" "}
        {describeRange(assignment.firstAddress, assignment.lastAddress)}. This is refused while one
        of them is a floating IP.
      </p>
    </ActionDialog>
  );
}
