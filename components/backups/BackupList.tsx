import type { ReactNode } from "react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import type { Backup } from "@/lib/backups";
import { formatBytes } from "@/lib/format-bytes";
import { formatMb } from "@/lib/vm";

const STATUS: Record<Backup["status"], string | null> = {
  CREATING: "Being made",
  AVAILABLE: null,
  DELETING: "Being deleted",
};

/** Backups with their size, kind and end date. */
export function BackupList({
  backups,
  actions,
}: {
  backups: Backup[];
  actions: (backup: Backup) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-console-separator">
      {backups.map((backup) => (
        <li key={backup.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-content">
              {formatDetailDate(backup.madeAt)}
              {STATUS[backup.status] && <Badge variant="info">{STATUS[backup.status]}</Badge>}
              {backup.verified === false && <Badge variant="error">Verification failed</Badge>}
            </p>
            {backup.note && (
              <p className="break-words text-sm text-content-secondary">{backup.note}</p>
            )}
            <p className="text-sm text-console-muted">
              {[
                backup.kind === "MANUAL" ? "Manual" : "Scheduled",
                backup.sizeBytes != null && formatBytes(backup.sizeBytes, 1),
                backup.cpus && `${backup.cpus} vCPU`,
                backup.memoryMb && formatMb(backup.memoryMb),
                backup.verified && "verified",
                backup.encrypted && "encrypted",
                backup.expiresAt && `deleted ${formatDetailDate(backup.expiresAt)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex gap-2">{actions(backup)}</div>
        </li>
      ))}
    </ul>
  );
}
