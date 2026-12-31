"use client";

import { useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { HeldDialog } from "@/components/approvals/HeldDialog";
import { BackupList } from "@/components/backups/BackupList";
import { RestoreDialog } from "@/components/backups/RestoreDialog";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import type { HeldRequest } from "@/lib/approvals";
import { fetchDeletedVms, type Backup } from "@/lib/backups";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import { useTenantId } from "@/lib/use-tenant-id";

export default function DeletedVmsPage() {
  const { tenantId } = useTenantId();
  const { can } = useCapabilities();
  const load = useCallback(() => fetchDeletedVms(tenantId!), [tenantId]);
  const { data, error, reload } = useLoaded(tenantId ? load : null);
  const [restoring, setRestoring] = useState<{ backup: Backup; vmName: string } | null>(null);
  const [held, setHeld] = useState<HeldRequest | null>(null);
  const canRestore = can("backup", "restore") && can("vm", "create");

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 space-y-6 py-8">
        <ContentPageHeader
          title="Deleted VMs"
          description="VMs that were deleted and still have backups. Restore one as a new VM before its backups are deleted too."
        />
        {data ? (
          data.length === 0 ? (
            <p className="py-12 text-center text-sm text-console-muted">
              No deleted VM has backups.
            </p>
          ) : (
            data.map(({ vmId, name, deletedAt, backupsDeletedAt, backups }) => (
              <Card key={vmId}>
                <CardHeader>
                  <CardTitle>{name}</CardTitle>
                  <p className="text-sm text-console-muted">
                    Deleted {formatDetailDate(deletedAt)}.{" "}
                    {backupsDeletedAt
                      ? `Its backups are deleted ${formatDetailDate(backupsDeletedAt)}.`
                      : "The backup server decides when its backups are deleted."}
                  </p>
                </CardHeader>
                <CardContent className="py-2">
                  <BackupList
                    backups={backups}
                    actions={(backup) =>
                      canRestore && (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Restore ${name} from ${formatDetailDate(backup.madeAt)}`}
                          disabled={backup.status !== "AVAILABLE"}
                          onClick={() => setRestoring({ backup, vmName: name })}
                        >
                          Restore
                        </Button>
                      )
                    }
                  />
                </CardContent>
              </Card>
            ))
          )
        ) : error ? (
          <LoadError what="the deleted VMs" message={describeError(error)} onRetry={reload} />
        ) : (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
          </div>
        )}
      </div>
      {restoring && tenantId && (
        <RestoreDialog
          tenantId={tenantId}
          {...restoring}
          onStarted={() => void reload()}
          onHeld={setHeld}
          onClose={() => setRestoring(null)}
        />
      )}
      {held && <HeldDialog held={held} onClose={() => setHeld(null)} />}
    </div>
  );
}
