"use client";

import { useState, useEffect } from "react";
import { Table, Column } from "@/components/ui/organisms/table";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Badge } from "@/components/ui/atoms/badge";
import { Dropdown, DropdownOption } from "@/components/ui/molecules/dropdown";
import { Trash2, UserPlus, Loader2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { AddUsersModal } from "@/components/users/AddUsersModal";
import { Button } from "@/components/ui/atoms/button";
import { apiGet, apiDelete } from "@/lib/api";
import { useOpenFromQuery } from "@/lib/use-open-from-query";

interface SystemUser {
  id: string;
  userId: string;
  /** Set when the role comes from a directory group. */
  group?: string;
  externalId: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

// API response interface matching the backend schema
interface ApiUser {
  user_id: string;
  external_id: string;
  identity_provider_id: string;
  username: string;
  email: string;
  display_name: string;
  user_metadata: Record<string, string>;
  user_created_at: string;
  user_updated_at: string;
  role_id: string;
  role_name: string;
  group_name?: string;
  scope_type: string;
  scope_id: string;
  expires_at: string | null;
}

export default function UsersPage() {
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  useOpenFromQuery("add", () => setIsAdding(true));

  // Fetch users on mount
  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet("/api/v1/system-users?perPage=200");
      const apiUsersList = Array.isArray(data) ? data : data?.items || [];

      // Map API response to SystemUser interface
      const mappedUsers: SystemUser[] = apiUsersList.map((apiUser: ApiUser) => ({
        id: `${apiUser.user_id}:${apiUser.role_name}:${apiUser.group_name ?? ""}`,
        userId: apiUser.user_id,
        group: apiUser.group_name?.replace(/^\//, ""),
        externalId: apiUser.external_id,
        name: apiUser.display_name || apiUser.username,
        email: apiUser.email,
        role: apiUser.role_name,
        createdAt: apiUser.user_created_at
          ? new Date(apiUser.user_created_at).toLocaleDateString()
          : "—",
      }));

      setUsers(mappedUsers);
    } catch (error) {
      console.error("Error fetching users:", error);
      setUsers([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (user: SystemUser) => {
    if (
      window.confirm(
        `Remove system access for "${user.name}"? Their account in the identity provider is kept.`
      )
    ) {
      try {
        await apiDelete(`/api/v1/system-users/${user.userId}`);
        await fetchUsers();
      } catch (error) {
        console.error("Error removing user:", error);
        alert(error instanceof Error ? error.message : "Failed to remove user.");
      }
    }
  };

  const getContextMenuOptions = (user: SystemUser): DropdownOption[] => [
    {
      label: "Remove access",
      icon: <Trash2 size={14} />,
      variant: "danger",
      onClick: () => handleDelete(user),
    },
  ];

  const userColumns: Column<SystemUser>[] = [
    {
      key: "actions",
      header: "",
      cell: (row: SystemUser) =>
        row.group ? null : (
          <div className="flex justify-start" onClick={(e) => e.stopPropagation()}>
            <Dropdown
              trigger={<RowActionsTrigger title="Actions" />}
              options={getContextMenuOptions(row)}
              position="right"
              usePortal={true}
            />
          </div>
        ),
      sortable: false,
    },
    {
      key: "name",
      header: "Name",
      cell: (row: SystemUser) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-gray-900 dark:text-gray-100">{row.name}</span>
        </div>
      ),
      sortable: true,
    },
    {
      key: "email",
      header: "Email",
      cell: (row: SystemUser) => (
        <span className="text-sm text-gray-600 dark:text-gray-400">{row.email}</span>
      ),
      sortable: true,
    },
    {
      key: "role",
      header: "Role",
      cell: (row: SystemUser) => (
        <span className="flex items-center gap-2">
          <Badge variant="default">{row.role}</Badge>
          {row.group && <span className="text-xs text-console-muted">from group {row.group}</span>}
        </span>
      ),
      sortable: true,
    },
    {
      key: "createdAt",
      header: "Created",
      cell: (row: SystemUser) => (
        <span className="text-sm text-gray-600 dark:text-gray-400">{row.createdAt}</span>
      ),
      sortable: true,
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="System Users"
          description="Manage system-level users and their permissions"
          actions={
            <Button onClick={() => setIsAdding(true)} leftIcon={<UserPlus size={16} />}>
              Add User
            </Button>
          }
        />

        <DataRegion>
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="users" message={loadError} onRetry={fetchUsers} />
          ) : (
            <Table
              itemLabel="users"
              columns={userColumns}
              data={users}
              emptyMessage="No users found"
              overflowVisibleColumnKeys={["actions"]}
            />
          )}
        </DataRegion>
        {isAdding && (
          <AddUsersModal
            scope={{ type: "system" }}
            existingExternalIds={users.filter((u) => !u.group).map((user) => user.externalId)}
            onClose={() => setIsAdding(false)}
            onAdded={fetchUsers}
          />
        )}
      </div>
    </div>
  );
}
