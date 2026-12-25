"use client";

import { useState, useEffect, useCallback } from "react";
import { Table, Column } from "@/components/ui/organisms/table";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { LoadError } from "@/components/ui/molecules/load-error";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Badge } from "@/components/ui/atoms/badge";
import { Loader2 } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useTenantId } from "@/lib/use-tenant-id";

interface TenantUserRow {
  user_id: string;
  username?: string;
  email?: string;
  display_name?: string;
  role_name?: string;
  group_name?: string | null;
  scope_type?: string;
  expires_at?: string | null;
}

function TenantUsers({ tenantId }: { tenantId: string }) {
  const [users, setUsers] = useState<TenantUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet<{ items?: TenantUserRow[] }>(`/api/v1/tenants/${tenantId}/users`);
      const list = Array.isArray(data) ? data : (data?.items ?? []);
      // The table keys rows by id, and a person can be listed once per role.
      setUsers(list.map((u) => ({ ...u, id: `${u.user_id}:${u.role_name}:${u.group_name}` })));
    } catch (error) {
      setUsers([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  const columns: Column<TenantUserRow>[] = [
    {
      key: "display_name",
      header: "Name",
      cell: (row) => (
        <div className="font-medium text-gray-900 dark:text-gray-100">
          {row.display_name ?? row.username ?? row.user_id}
        </div>
      ),
      sortable: true,
    },
    {
      key: "email",
      header: "Email",
      cell: (row) => (
        <span className="text-gray-600 dark:text-gray-400 text-sm">{row.email ?? "—"}</span>
      ),
      sortable: true,
    },
    {
      key: "role_name",
      header: "Role",
      cell: (row) => (
        <span className="flex items-center gap-2">
          <Badge variant="default">{row.role_name ?? "—"}</Badge>
          {row.group_name && (
            <span className="text-xs text-console-muted">
              from group {row.group_name.replace(/^\//, "")}
            </span>
          )}
        </span>
      ),
      sortable: true,
    },
    {
      key: "scope_type",
      header: "Scope",
      cell: (row) => (
        <span className="text-gray-500 dark:text-gray-400 text-sm">{row.scope_type ?? "—"}</span>
      ),
      sortable: true,
    },
    {
      key: "expires_at",
      header: "Expires",
      cell: (row) => (
        <span className="text-gray-500 dark:text-gray-400 text-sm">
          {row.expires_at ? new Date(row.expires_at).toLocaleDateString() : "—"}
        </span>
      ),
      sortable: true,
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader title="Users" />
        <DataRegion>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="users" message={loadError} onRetry={load} />
          ) : (
            <Table
              itemLabel="users"
              columns={columns}
              data={users}
              emptyMessage="No users in this tenant"
              overflowVisibleColumnKeys={[]}
            />
          )}
        </DataRegion>
      </div>
    </div>
  );
}

export default function TenantUsersPage() {
  const { tenantId } = useTenantId();
  return tenantId ? <TenantUsers key={tenantId} tenantId={tenantId} /> : null;
}
