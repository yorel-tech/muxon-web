"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { RoleModal } from "@/components/access/RoleModal";
import { RoleTable } from "@/components/access/RoleTable";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import type { PermissionInfo, RoleDetail } from "@/lib/access";
import { apiDelete, apiGet } from "@/lib/api";

type Editing = { role: RoleDetail | null; template?: RoleDetail };

export default function SystemRolesPage() {
  const [roles, setRoles] = useState<RoleDetail[]>([]);
  const [permissions, setPermissions] = useState<PermissionInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [roleList, permissionList] = await Promise.all([
        apiGet<{ items?: RoleDetail[] }>("/api/v1/roles"),
        apiGet<{ items?: PermissionInfo[] }>("/api/v1/permissions"),
      ]);
      setRoles(roleList.items ?? []);
      setPermissions(permissionList.items ?? []);
    } catch (error) {
      setRoles([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (role: RoleDetail) => {
    if (!window.confirm(`Delete the role "${role.name}"?`)) return;
    try {
      await apiDelete(`/api/v1/roles/${role.id}`);
      await load();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to delete the role.");
    }
  };

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Roles"
          description="Built-in roles, and roles you make from single permissions"
          actions={
            <Button onClick={() => setEditing({ role: null })} leftIcon={<Plus size={16} />}>
              New role
            </Button>
          }
        />
        <DataRegion>
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="roles" message={loadError} onRetry={load} />
          ) : (
            <RoleTable
              roles={roles}
              actions={(role) => (
                <div className="flex justify-end gap-2">
                  {role.immutable ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditing({ role: null, template: role })}
                    >
                      Copy
                    </Button>
                  ) : (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => setEditing({ role })}>
                        Edit
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => remove(role)}>
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              )}
            />
          )}
        </DataRegion>
        {editing && (
          <RoleModal
            {...editing}
            permissions={permissions}
            onClose={() => setEditing(null)}
            onSaved={load}
          />
        )}
      </div>
    </div>
  );
}
