"use client";

import { useState, useEffect, useCallback } from "react";
import { Loader2 } from "lucide-react";
import { RoleTable } from "@/components/access/RoleTable";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import type { RoleDetail } from "@/lib/access";
import { apiGet } from "@/lib/api";
import { useTenantId } from "@/lib/use-tenant-id";

export default function TenantRolesPage() {
  const { tenantId } = useTenantId();
  const [roles, setRoles] = useState<RoleDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet<{ items?: RoleDetail[] }>(`/api/v1/tenants/${tenantId}/roles`);
      // Platform roles cannot be given in a tenant.
      setRoles((data.items ?? []).filter((role) => role.scopeType !== "system"));
    } catch (error) {
      setRoles([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Roles"
          description="The roles you can give in this tenant. System administrators define them."
        />
        <DataRegion>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="roles" message={loadError} onRetry={load} />
          ) : (
            <RoleTable roles={roles} />
          )}
        </DataRegion>
      </div>
    </div>
  );
}
