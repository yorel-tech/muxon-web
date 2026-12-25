"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { formatDate, type ApiToken } from "@/lib/access";
import { apiDelete, apiGet, apiPost } from "@/lib/api";

const LIFETIMES = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "180 days" },
  { value: "365", label: "1 year" },
];

/** Creates a token and shows its secret, which cannot be read again. */
function NewTokenModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [days, setDays] = useState("90");
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setIsSaving(true);
    setError(null);
    try {
      // A minute short of the limit, so that a slow clock does not refuse a one year token.
      const expiresAt = new Date(Date.now() + Number(days) * 86_400_000 - 60_000);
      const created = await apiPost<{ token: string }>("/api/v1/me/api-tokens", {
        name: name.trim(),
        expiresAt: expiresAt.toISOString(),
      });
      setSecret(created.token);
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create the token");
    } finally {
      setIsSaving(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret ?? "");
      setCopied(true);
    } catch {
      setError("Copying failed. Select the token and copy it yourself.");
    }
  };

  return (
    <Modal
      isOpen
      // The secret is lost once this closes, so only the button closes it then.
      closeOnOverlayClick={!secret}
      closeOnEscapeKey={!secret}
      showClose={!secret}
      onClose={isSaving ? () => {} : onClose}
      title={secret ? "Copy your token" : "New API token"}
    >
      {secret ? (
        <div className="space-y-4">
          <p className="text-sm text-console-muted">
            This is the only time the token is shown. Send it as{" "}
            <code>Authorization: Bearer &lt;token&gt;</code>.
          </p>
          <code className="block select-all break-all rounded-lg border border-panel bg-sunken px-3 py-2 text-sm text-content">
            {secret}
          </code>
          {error && (
            <p role="alert" className="text-sm text-error-600">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={copy} leftIcon={<Copy size={16} />}>
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-console-muted">
            A token can do everything you can, until it expires or you revoke it.
          </p>
          <Input
            label="Name"
            fullWidth
            placeholder="What is it for? e.g. terraform"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            label="Expires after"
            fullWidth
            value={days}
            onChange={setDays}
            options={LIFETIMES}
          />
          {error && (
            <p role="alert" className="text-sm text-error-600">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={create} disabled={isSaving || !name.trim()}>
              {isSaving ? "Creating…" : "Create token"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function TokenTable({
  path,
  withOwner,
  reload,
}: {
  path: string;
  withOwner: boolean;
  reload: number;
}) {
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await apiGet<{ items?: ApiToken[] }>(path);
      setTokens(data.items ?? []);
    } catch (e) {
      setTokens([]);
      setLoadError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load, reload]);

  const revoke = async (token: ApiToken) => {
    if (!window.confirm(`Revoke "${token.name}"? Anything that uses it stops working.`)) return;
    try {
      await apiDelete(`${path}/${token.id}`);
      await load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed to revoke the token.");
    }
  };

  const text = (value: string) => <span className="text-sm text-console-muted">{value}</span>;
  const columns: Column<ApiToken>[] = [
    {
      key: "name",
      header: "Name",
      cell: (row) => <span className="font-medium text-content">{row.name}</span>,
      sortable: true,
    },
    ...(withOwner
      ? [
          {
            key: "owner",
            header: "Owner",
            cell: (row: ApiToken) => text(row.owner ?? "—"),
            sortable: true,
          },
        ]
      : []),
    { key: "tokenPrefix", header: "Token", cell: (row) => <code>{row.tokenPrefix}…</code> },
    {
      key: "createdAt",
      header: "Created",
      cell: (row) => text(formatDate(row.createdAt)),
      sortable: true,
    },
    {
      key: "expiresAt",
      header: "Expires",
      cell: (row) =>
        new Date(row.expiresAt) < new Date() ? (
          <span className="text-sm text-error-600">Expired</span>
        ) : (
          text(formatDate(row.expiresAt))
        ),
      sortable: true,
    },
    {
      key: "lastUsedAt",
      header: "Last used",
      cell: (row) => text(row.lastUsedAt ? formatDate(row.lastUsedAt) : "Never"),
      sortable: true,
    },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <Button variant="secondary" size="sm" onClick={() => revoke(row)}>
          Revoke
        </Button>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
      </div>
    );
  }
  if (loadError) return <LoadError what="API tokens" message={loadError} onRetry={load} />;
  return <Table itemLabel="tokens" columns={columns} data={tokens} emptyMessage="No API tokens" />;
}

/** The caller's own tokens, and for system administrators everyone's. */
export function ApiTokensPage({ showEveryone = false }: { showEveryone?: boolean }) {
  const [isCreating, setIsCreating] = useState(false);
  const [reload, setReload] = useState(0);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="API tokens"
          description="Tokens let scripts, the CLI and Terraform call the API as you"
          actions={
            <Button onClick={() => setIsCreating(true)} leftIcon={<KeyRound size={16} />}>
              New token
            </Button>
          }
        />
        <DataRegion>
          <TokenTable path="/api/v1/me/api-tokens" withOwner={false} reload={reload} />
        </DataRegion>
        {showEveryone && (
          <section className="mt-10">
            <h2 className="mb-3 text-lg font-semibold text-content">All users&apos; tokens</h2>
            <DataRegion>
              <TokenTable path="/api/v1/api-tokens" withOwner reload={reload} />
            </DataRegion>
          </section>
        )}
        {isCreating && (
          <NewTokenModal
            onClose={() => setIsCreating(false)}
            onCreated={() => setReload((n) => n + 1)}
          />
        )}
      </div>
    </div>
  );
}
