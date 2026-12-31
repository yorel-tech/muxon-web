import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { BACKUP_STATE, type VmBackupState } from "@/lib/backups";

/** The backup status of a VM. An overdue one says when the last backup was made. */
export function BackupStatusBadge({
  status,
  lastBackupAt,
}: {
  status: VmBackupState;
  lastBackupAt?: string | null;
}) {
  const { label, variant } = BACKUP_STATE[status];
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant={variant}>{label}</Badge>
      {status === "OVERDUE" && (
        <span className="text-xs text-console-muted">
          {lastBackupAt ? `Last backup: ${formatDetailDate(lastBackupAt)}` : "Never backed up"}
        </span>
      )}
    </div>
  );
}
