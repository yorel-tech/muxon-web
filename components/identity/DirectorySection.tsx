"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { DirectoryModal } from "@/components/identity/DirectoryModal";
import { GroupMappingModal } from "@/components/identity/GroupMappingModal";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import {
  deleteGroupMapping,
  disconnectDirectory,
  fetchDirectory,
  fetchGroupMappings,
  syncDirectory,
  type Directory,
  type GroupMapping,
} from "@/lib/identity";

/** The Active Directory or LDAP connection, and the roles its groups hold. */
export function DirectorySection() {
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [mappings, setMappings] = useState<GroupMapping[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<"directory" | "mapping" | null>(null);

  const load = async () => {
    setLoadError(null);
    try {
      const current = await fetchDirectory();
      setMappings(current.configured ? await fetchGroupMappings() : []);
      setDirectory(current);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await load();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The change failed");
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<GroupMapping>[] = [
    { key: "group", header: "Group", cell: (row) => row.group.replace(/^\//, ""), sortable: true },
    { key: "roleName", header: "Role", cell: (row) => row.roleName, sortable: true },
    {
      key: "scopeType",
      header: "Where",
      cell: (row) => (row.scopeType === "system" ? "Platform" : (row.tenantName ?? row.tenantId)),
      sortable: true,
    },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Take ${row.roleName} away from this group?`)) {
                run(() => deleteGroupMapping(row.id));
              }
            }}
          >
            Remove
          </Button>
        </div>
      ),
      sortable: false,
    },
  ];

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-[color:var(--text-primary)]">
        Active Directory / LDAP
      </h2>
      {actionError && (
        <p role="alert" className="mb-3 text-sm text-error-600">
          {actionError}
        </p>
      )}
      <DataRegion>
        {loadError ? (
          <LoadError what="the directory" message={loadError} onRetry={load} />
        ) : !directory ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
          </div>
        ) : !directory.configured ? (
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
            <p className="text-sm text-console-muted">
              Connect a directory so that people sign in with the accounts they already have.
            </p>
            <Button onClick={() => setModal("directory")}>Connect a directory</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
            <div className="min-w-0 text-sm">
              <p className="font-medium text-content">{directory.connectionUrl}</p>
              <p className="truncate text-console-muted">{directory.usersDn}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => run(syncDirectory)}
              >
                Sync now
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setModal("directory")}
              >
                Edit
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Disconnect the directory? Its users can no longer sign in, and the roles given to its groups are removed."
                    )
                  ) {
                    run(disconnectDirectory);
                  }
                }}
              >
                Disconnect
              </Button>
            </div>
          </div>
        )}
      </DataRegion>

      {directory?.configured && (
        <div className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-semibold text-[color:var(--text-primary)]">Group roles</h3>
            <Button size="sm" onClick={() => setModal("mapping")} disabled={!directory.groupsDn}>
              Add group role
            </Button>
          </div>
          {!directory.groupsDn && (
            <p className="mb-3 text-sm text-console-muted">
              Add the groups DN to the directory to give roles to groups.
            </p>
          )}
          <DataRegion>
            <Table columns={columns} data={mappings} emptyMessage="No group has a role yet" />
          </DataRegion>
        </div>
      )}
      {modal === "directory" && directory && (
        <DirectoryModal directory={directory} onClose={() => setModal(null)} onSaved={load} />
      )}
      {modal === "mapping" && <GroupMappingModal onClose={() => setModal(null)} onSaved={load} />}
    </section>
  );
}
