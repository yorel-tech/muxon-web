"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { STARTER_DEFINITION } from "@/components/blueprint/BlueprintFormModal";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import type { Column } from "@/components/ui/organisms/table";
import { fetchBlueprints } from "@/lib/api/blueprints";
import { authoring, saveBlueprintSettings } from "@/lib/api/published-blueprints";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { Blueprint } from "@/types/blueprint";
import type { ManagedBlueprintItem } from "@/types/published-blueprint";

function NewBlueprintDialog({
  tenantId,
  href,
  onClose,
}: {
  tenantId: string | null;
  href: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceId, setSourceId] = useState("");
  // The platform has no blueprints to start from. Without the list, the example still works.
  const loadSources = useMemo(
    () => (tenantId ? () => fetchBlueprints(tenantId).catch((): Blueprint[] => []) : null),
    [tenantId]
  );
  const sources = useLoaded(loadSources).data ?? [];

  const choose = (id: string) => {
    setSourceId(id);
    const source = sources.find((item) => item.id === id);
    if (!source) return;
    if (!name) setName(source.name);
    if (!description) setDescription(source.description ?? "");
  };

  return (
    <ActionDialog
      title="New published blueprint"
      submitLabel="Create draft"
      submitDisabled={!name.trim()}
      onSubmit={async () => {
        const source = sources.find((item) => item.id === sourceId);
        const { id } = await authoring(tenantId).create({
          name: name.trim(),
          description: description.trim() || null,
          definition: source?.definition ?? STARTER_DEFINITION,
        });
        router.push(`${href}/${id}`);
      }}
      onClose={onClose}
    >
      {sources.length > 0 && (
        <SelectField
          label="Start from"
          value={sourceId}
          onChange={choose}
          options={[
            { value: "", label: "An example" },
            ...sources.map((source) => ({ value: source.id, label: source.name })),
          ]}
          helperText="The draft gets a copy. The blueprint itself does not change."
        />
      )}
      <TextField label="Name" value={name} onChange={setName} />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
      <p className="text-sm text-console-muted">
        Nobody can deploy it before you publish a version.
      </p>
    </ActionDialog>
  );
}

/** Whether a second person approves versions. One setting for the platform and all tenants. */
function ApprovalSetting({ needed, onSaved }: { needed: boolean; onSaved: () => Promise<void> }) {
  const { can } = useCapabilities();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isOn, setIsOn] = useState(needed);
  if (!can("approval", "manageRules")) {
    return needed ? (
      <p className="mb-4 text-sm text-console-muted">
        A second person has to approve every new version.
      </p>
    ) : null;
  }
  const save = async (publishNeedsApproval: boolean) => {
    setIsOn(publishNeedsApproval);
    setSaving(true);
    setError(null);
    try {
      await saveBlueprintSettings({ publishNeedsApproval });
      await onSaved();
    } catch (e) {
      setIsOn(!publishNeedsApproval);
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mb-4">
      <Checkbox
        size="sm"
        label="A second person has to approve every new version"
        helperText="For the blueprints of the platform and of all tenants."
        checked={isOn}
        disabled={saving}
        onChange={(event) => void save(event.target.checked)}
      />
      {error && (
        <p role="alert" className="mt-1 text-sm text-error-600">
          {error}
        </p>
      )}
    </div>
  );
}

function describeSharing({ sharedWithAll, sharedWith }: ManagedBlueprintItem): string {
  if (sharedWithAll) return "All tenants";
  if (sharedWith === 0) return "Nobody";
  return sharedWith === 1 ? "1 tenant" : `${sharedWith} tenants`;
}

/** The blueprints that the platform or a tenant publishes, for those who manage them. */
export function ManagedBlueprints({ tenantId, href }: { tenantId: string | null; href: string }) {
  const api = useMemo(() => authoring(tenantId), [tenantId]);
  const { data, ...loaded } = useLoaded(api.list);
  const [isCreating, setIsCreating] = useState(false);

  const columns: Column<ManagedBlueprintItem>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (row) => (
        <>
          <Link
            href={`${href}/${row.id}`}
            className="font-medium text-content hover:text-accent-ink hover:underline"
          >
            {row.name}
          </Link>
          {row.description && (
            <span className="block max-w-72 truncate text-sm text-console-muted">
              {row.description}
            </span>
          )}
        </>
      ),
    },
    {
      key: "latestVersion",
      header: "Offered",
      sortable: true,
      cell: (row) => (row.latestVersion ? `Version ${row.latestVersion}` : "Nothing yet"),
    },
    {
      key: "draft",
      header: "Draft",
      cell: (row) =>
        row.waitingRequestId ? (
          <Badge variant="warning">Waits for approval</Badge>
        ) : row.draftChanged ? (
          <Badge variant="info">Not published</Badge>
        ) : (
          "Published"
        ),
    },
    ...(tenantId ? [] : [{ key: "sharedWith", header: "Shared with", cell: describeSharing }]),
    { key: "stacks", header: "Stacks", sortable: true, cell: (row) => row.stacks },
    {
      key: "updatedAt",
      header: "Draft saved",
      sortable: true,
      cell: (row) => formatDetailDate(row.updatedAt),
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Published blueprints"
          description={
            tenantId
              ? "Blueprints that you publish in versions for the users of this tenant. They choose from your form and do not see the definition."
              : "Blueprints that you publish in versions and share with tenants. Their users choose from your form and do not see the definition."
          }
          actions={
            <Button leftIcon={<Plus size={16} />} onClick={() => setIsCreating(true)}>
              New published blueprint
            </Button>
          }
        />
        <DataRegion>
          {data && !tenantId && (
            <ApprovalSetting needed={data.publishNeedsApproval} onSaved={loaded.reload} />
          )}
          {data?.publishNeedsApproval && tenantId && (
            <p className="mb-4 text-sm text-console-muted">
              A second person has to approve every new version.
            </p>
          )}
          <ResourceTable
            what="published blueprints"
            loaded={{ ...loaded, data: data?.items ?? null }}
            columns={columns}
            filterPlaceholder="Search by name"
            emptyMessage="No published blueprints yet"
          />
        </DataRegion>
        {isCreating && (
          <NewBlueprintDialog
            tenantId={tenantId}
            href={href}
            onClose={() => setIsCreating(false)}
          />
        )}
      </div>
    </div>
  );
}
