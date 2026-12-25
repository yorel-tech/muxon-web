"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/atoms/badge";
import { Table, type Column } from "@/components/ui/organisms/table";
import { scopeLabel, type RoleDetail } from "@/lib/access";

const SHOWN_PERMISSIONS = 4;

export function RoleTable({
  roles,
  actions,
}: {
  roles: RoleDetail[];
  actions?: (role: RoleDetail) => ReactNode;
}) {
  const columns: Column<RoleDetail>[] = [
    {
      key: "name",
      header: "Role",
      cell: (row) => <span className="font-medium text-content">{row.name}</span>,
      sortable: true,
    },
    {
      key: "description",
      header: "Description",
      cell: (row) => <span className="text-sm text-console-muted">{row.description || "—"}</span>,
      sortable: true,
    },
    {
      key: "scopeType",
      header: "Kind",
      cell: (row) => (
        <span className="text-sm text-console-muted">
          {scopeLabel(row.scopeType)}, {row.immutable ? "built in" : "custom"}
        </span>
      ),
      sortable: true,
    },
    {
      key: "permissions",
      header: "Permissions",
      cell: (row) => (
        <div className="flex flex-wrap gap-1" title={row.permissions.join(", ")}>
          {row.permissions.slice(0, SHOWN_PERMISSIONS).map((permission) => (
            <Badge key={permission} variant="default" className="text-xs">
              {permission}
            </Badge>
          ))}
          {row.permissions.length > SHOWN_PERMISSIONS && (
            <Badge variant="secondary">+{row.permissions.length - SHOWN_PERMISSIONS} more</Badge>
          )}
        </div>
      ),
    },
    ...(actions ? [{ key: "actions", header: "", cell: actions }] : []),
  ];

  return <Table itemLabel="roles" columns={columns} data={roles} emptyMessage="No roles" />;
}
