import { Loader2 } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/atoms/badge";
import { jobName } from "@/lib/jobs";
import { expiryLabel, isExpiringSoon } from "@/lib/lease";
import type { Vm } from "@/types/vm";

const STATUS_VARIANT: Record<string, BadgeProps["variant"]> = {
  ACTIVE: "success",
  STOPPED: "default",
  SUSPENDED: "default",
  DELETED: "default",
  ERROR: "error",
};

/**
 * The VM's status and, while a task is waiting or running on it, that it is busy with that task. An
 * expiry date shows once it is near.
 */
export function VmStatusBadge({
  vm,
  stacked = false,
}: {
  vm: Pick<Vm, "status" | "current_task" | "lease">;
  /** Puts the task below the status, for narrow table columns. */
  stacked?: boolean;
}) {
  const { current_task: task, lease } = vm;
  return (
    <div className={stacked ? "flex flex-col items-start gap-1" : "flex items-center gap-2"}>
      <Badge variant={STATUS_VARIANT[vm.status] ?? "warning"}>{vm.status}</Badge>
      {task && (
        <Badge variant="info">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          Busy: {jobName(task.jobType)}
          {task.progressPercentage > 0 && ` ${task.progressPercentage}%`}
        </Badge>
      )}
      {lease && (lease.expired || isExpiringSoon(lease)) && (
        <Badge variant="warning">{expiryLabel(lease)}</Badge>
      )}
    </div>
  );
}
