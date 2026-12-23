"use client";

import { useState, useEffect } from "react";
import { Table, Column } from "@/components/ui/organisms/table";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Badge } from "@/components/ui/atoms/badge";
import { Dropdown, DropdownOption } from "@/components/ui/molecules/dropdown";
import { Plus, Edit, Trash2, Eye, RefreshCw, Ban, Loader2 } from "lucide-react";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api";
import { fetchConfiguredIdp, type IdpServer } from "@/lib/idp";

interface IdpUser {
  sub: string;
  preferredUsername: string;
  preferred_username?: string;
  email: string;
  name?: string;
}

export default function IdpsPage() {
  const [idpServers, setIdpServers] = useState<IdpServer[]>([]);
  const [users, setUsers] = useState<IdpUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [usersError, setUsersError] = useState<string | null>(null);

  // Fetch IDP servers and users on mount
  useEffect(() => {
    fetchIdpData();
  }, []);

  const fetchIdpData = async () => {
    setIsLoading(true);
    setLoadError(null);
    setUsersError(null);
    try {
      const idp = await fetchConfiguredIdp();
      setIdpServers(idp ? [idp] : []);
      if (idp) {
        await fetchIdpUsers(idp.id);
      } else {
        setUsers([]);
      }
    } catch (error) {
      console.error("Error fetching IDP data:", error);
      setIdpServers([]);
      setUsers([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchIdpUsers = async (idpId: string) => {
    try {
      // Use the IDP's ID to fetch users (same logic as page.tsx)
      const data = await apiGet(`/api/v1/idps/${idpId}/users`);
      // Handle both array and wrapped response formats
      // API returns OidcUserList with 'items' property
      const usersList = Array.isArray(data) ? data : data.items || [];
      // Map snake_case properties to camelCase if needed (same logic as page.tsx)
      const mappedUsers = usersList.map((user: any) => ({
        sub: user.sub,
        preferredUsername: user.preferredUsername || user.preferred_username,
        email: user.email,
        name: user.name,
      }));
      setUsers(mappedUsers);
    } catch (error) {
      console.error("Error fetching IDP users:", error);
      setUsersError(error instanceof Error ? error.message : "Unknown error");
      setUsers([]);
    }
  };

  const handleViewDetails = (idp: IdpServer) => {
    console.log("View details for:", idp.id);
    // Navigate to IDP details page
  };

  const handleEdit = (idp: IdpServer) => {
    console.log("Edit IDP:", idp.id);
    // Open edit modal
  };

  const handleSync = async (idp: IdpServer) => {
    console.log("Sync IDP:", idp.id);
    try {
      await apiPost(`/api/v1/idps/${idp.id}/sync`, {});
      await fetchIdpData();
    } catch (error) {
      console.error("Error syncing IDP:", error);
      alert("Failed to sync IDP.");
    }
  };

  const handleDisable = async (idp: IdpServer) => {
    console.log("Disable IDP:", idp.id);
    try {
      await apiPut(`/api/v1/idps/${idp.id}`, { enabled: false });
      await fetchIdpData();
    } catch (error) {
      console.error("Error disabling IDP:", error);
      alert("Failed to disable IDP.");
    }
  };

  const handleDelete = async (idp: IdpServer) => {
    if (window.confirm(`Are you sure you want to delete IDP "${idp.name}"?`)) {
      try {
        await apiDelete(`/api/v1/idps/${idp.id}`);
        await fetchIdpData();
      } catch (error) {
        console.error("Error deleting IDP:", error);
        alert("Failed to delete IDP.");
      }
    }
  };

  const getContextMenuOptions = (idp: IdpServer): DropdownOption[] => [
    {
      label: "View Details",
      icon: <Eye size={14} />,
      onClick: () => handleViewDetails(idp),
    },
    {
      label: "Edit",
      icon: <Edit size={14} />,
      onClick: () => handleEdit(idp),
    },
    {
      label: "Sync",
      icon: <RefreshCw size={14} />,
      onClick: () => handleSync(idp),
    },
    {
      label: "Disable",
      icon: <Ban size={14} />,
      variant: "warning",
      onClick: () => handleDisable(idp),
    },
    {
      label: "Delete",
      icon: <Trash2 size={14} />,
      variant: "danger",
      onClick: () => handleDelete(idp),
    },
  ];

  const idpColumns: Column<IdpServer>[] = [
    {
      key: "actions",
      header: "",
      cell: (row: IdpServer) => (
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
      cell: (row: IdpServer) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-gray-900 dark:text-gray-100">{row.name}</span>
        </div>
      ),
      sortable: true,
    },
    {
      key: "protocol",
      header: "Protocol",
      cell: (row: IdpServer) => <Badge variant="default">{row.protocol || "N/A"}</Badge>,
      sortable: true,
    },
    {
      key: "enabled",
      header: "Status",
      cell: (row: IdpServer) => (
        <Badge variant={row.enabled ? "success" : "default"}>
          {row.enabled ? "Enabled" : "Disabled"}
        </Badge>
      ),
      sortable: true,
    },
  ];

  const userColumns: Column<IdpUser>[] = [
    {
      key: "preferredUsername",
      header: "Username",
      cell: (row: IdpUser) => (
        <span className="font-medium text-gray-900 dark:text-gray-100">
          {row.preferredUsername}
        </span>
      ),
      sortable: true,
    },
    {
      key: "name",
      header: "Name",
      cell: (row: IdpUser) => (
        <span className="text-gray-600 dark:text-gray-400">{row.name || "-"}</span>
      ),
      sortable: true,
    },
    {
      key: "email",
      header: "Email",
      cell: (row: IdpUser) => <span className="text-gray-600 dark:text-gray-400">{row.email}</span>,
      sortable: true,
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Identity Providers"
          description="Manage your identity providers for user authentication"
          actions={
            <button className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover">
              <Plus size={18} />
              <span>Add Provider</span>
            </button>
          }
        />

        <section className="mb-10">
          <h2 className="mb-3 text-lg font-semibold text-[color:var(--text-primary)]">
            Identity Provider Servers
          </h2>
          <DataRegion>
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
              </div>
            ) : loadError ? (
              <LoadError what="identity providers" message={loadError} onRetry={fetchIdpData} />
            ) : (
              <Table
                itemLabel="identity providers"
                columns={idpColumns}
                data={idpServers}
                emptyMessage="No IDP servers configured"
                onRowClick={(row) => handleViewDetails(row)}
                overflowVisibleColumnKeys={["actions"]}
              />
            )}
          </DataRegion>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold text-[color:var(--text-primary)]">IDP Users</h2>
          <DataRegion>
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
              </div>
            ) : loadError || usersError ? (
              <LoadError
                what="identity provider users"
                message={loadError ?? usersError}
                onRetry={fetchIdpData}
              />
            ) : (
              <Table columns={userColumns} data={users} emptyMessage="No users found" />
            )}
          </DataRegion>
        </section>
      </div>
    </div>
  );
}
