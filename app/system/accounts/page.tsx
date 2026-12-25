"use client";

import { useCallback, useEffect, useState } from "react";
import { Ban, CircleCheck, KeyRound, Loader2, Trash2, UserPlus } from "lucide-react";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { NewAccountModal } from "@/components/identity/NewAccountModal";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Dropdown, type DropdownOption } from "@/components/ui/molecules/dropdown";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { deleteAccount, fetchAccounts, setAccountEnabled, type Account } from "@/lib/identity";

/** The list is searched on the server, so only the first matches are loaded. */
const LIMIT = 200;

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ account?: Account } | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchAccounts(query, 1, LIMIT);
      setAccounts(data.items);
      setTotal(data.total);
    } catch (error) {
      setAccounts([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const run = async (action: () => Promise<void>) => {
    setActionError(null);
    try {
      await action();
      await load();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The change failed");
    }
  };

  const options = (account: Account): DropdownOption[] => [
    {
      label: "Set password",
      icon: <KeyRound size={14} />,
      onClick: () => setEditing({ account }),
    },
    {
      label: account.enabled ? "Disable" : "Enable",
      icon: account.enabled ? <Ban size={14} /> : <CircleCheck size={14} />,
      onClick: () => run(() => setAccountEnabled(account.id, !account.enabled)),
    },
    {
      label: "Delete",
      icon: <Trash2 size={14} />,
      variant: "danger",
      onClick: () => {
        if (window.confirm(`Delete the account "${account.username}" and all its roles?`)) {
          run(() => deleteAccount(account.id));
        }
      },
    },
  ];

  const columns: Column<Account>[] = [
    {
      key: "actions",
      header: "",
      cell: (row) =>
        row.source === "local" ? (
          <div className="flex justify-start" onClick={(e) => e.stopPropagation()}>
            <Dropdown
              trigger={<RowActionsTrigger title={`Actions for ${row.username}`} />}
              options={options(row)}
              position="right"
              usePortal={true}
            />
          </div>
        ) : null,
      sortable: false,
    },
    {
      key: "username",
      header: "Username",
      cell: (row) => <span className="font-medium text-content">{row.username}</span>,
      sortable: true,
    },
    {
      key: "firstName",
      header: "Name",
      cell: (row) => [row.firstName, row.lastName].filter(Boolean).join(" ") || "—",
      sortable: true,
    },
    { key: "email", header: "Email", cell: (row) => row.email || "—", sortable: true },
    {
      key: "source",
      header: "Source",
      cell: (row) => (
        <Badge variant="default">{row.source === "local" ? "Local" : "Directory"}</Badge>
      ),
      sortable: true,
    },
    {
      key: "enabled",
      header: "Status",
      cell: (row) => (
        <Badge variant={row.enabled ? "success" : "default"}>
          {row.enabled ? "Enabled" : "Disabled"}
        </Badge>
      ),
      sortable: true,
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Accounts"
          description="Who can sign in. Give an account a role under Users or in a tenant."
          actions={
            <Button onClick={() => setEditing({})} leftIcon={<UserPlus size={16} />}>
              Create account
            </Button>
          }
        />
        <div className="mb-4 max-w-sm">
          <Input
            aria-label="Search accounts"
            variant="search"
            fullWidth
            placeholder="Search by username, name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {actionError && (
          <p role="alert" className="mb-4 text-sm text-error-600">
            {actionError}
          </p>
        )}
        <DataRegion>
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : loadError ? (
            <LoadError what="accounts" message={loadError} onRetry={load} />
          ) : (
            <Table
              itemLabel="accounts"
              columns={columns}
              data={accounts}
              emptyMessage="No accounts found"
              overflowVisibleColumnKeys={["actions"]}
            />
          )}
        </DataRegion>
        {total > accounts.length && (
          <p className="mt-2 text-sm text-console-muted">
            Showing {accounts.length} of {total}. Search to find the others.
          </p>
        )}
        {editing && (
          <NewAccountModal
            account={editing.account}
            onClose={() => setEditing(null)}
            onSaved={load}
          />
        )}
      </div>
    </div>
  );
}
