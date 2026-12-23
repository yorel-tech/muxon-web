"use client";

import { useState, useEffect } from "react";
import { Table, Column } from "@/components/ui/organisms/table";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Loader2 } from "lucide-react";
import { IdpTable } from "@/components/idp/IdpTable";
import { fetchConfiguredIdp, type IdpServer } from "@/lib/idp";
import { fetchIdpUsers, type IdpUser } from "@/lib/users";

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
        await loadUsers(idp.id);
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

  const loadUsers = async (idpId: string) => {
    try {
      setUsers(await fetchIdpUsers(idpId));
    } catch (error) {
      console.error("Error fetching IDP users:", error);
      setUsersError(error instanceof Error ? error.message : "Unknown error");
      setUsers([]);
    }
  };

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
          title="Identity Provider"
          description="Where your users are managed and sign in"
        />

        <section className="mb-10">
          <h2 className="mb-3 text-lg font-semibold text-[color:var(--text-primary)]">Settings</h2>
          <DataRegion>
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
              </div>
            ) : loadError ? (
              <LoadError what="identity providers" message={loadError} onRetry={fetchIdpData} />
            ) : (
              <IdpTable servers={idpServers} onChanged={fetchIdpData} />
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
