"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RequestFields } from "@/components/blueprint/RequestFields";
import { DetailPage } from "@/components/entity-detail/DetailPage";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { ContentComparison } from "@/components/published-blueprints/ContentComparison";
import { DraftEditor } from "@/components/published-blueprints/DraftEditor";
import { SharingEditor } from "@/components/published-blueprints/SharingEditor";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Textarea } from "@/components/ui/atoms/textarea";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { Modal } from "@/components/ui/molecules/modal";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Tabs } from "@/components/ui/molecules/tabs";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { LoadingRows, ResourceTable } from "@/components/ui/organisms/resource-table";
import { authoring } from "@/lib/api/published-blueprints";
import { describeError } from "@/lib/networking";
import { initialTexts } from "@/lib/published-blueprints";
import { useLoaded } from "@/lib/use-loaded";
import type { BlueprintInput } from "@/types/blueprint";
import type {
  BlueprintContent,
  BlueprintForm,
  ManagedBlueprint,
  VersionSummary,
} from "@/types/published-blueprint";

type Authoring = ReturnType<typeof authoring>;

/** The form as users see it, to try it out. */
function PreviewDialog({
  inputs,
  form,
  onClose,
}: {
  inputs: BlueprintInput[];
  form: BlueprintForm;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => initialTexts(inputs));
  return (
    <Modal isOpen onClose={onClose} title="Preview of the form" size="lg">
      <div className="space-y-4">
        <p className="text-sm text-console-muted">
          Users also pick a datacenter, a stack name and an expiry date. Templates, sizes and
          subnets are lists for them.
        </p>
        <RequestFields
          inputs={inputs}
          form={form}
          values={values}
          onChange={(name, value) => setValues((previous) => ({ ...previous, [name]: value }))}
        />
        <div className="flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  );
}

function CompareDialog({
  api,
  id,
  number,
  draft,
  onClose,
}: {
  api: Authoring;
  id: string;
  number: number;
  draft: BlueprintContent;
  onClose: () => void;
}) {
  const version = useLoaded(useCallback(() => api.version(id, number), [api, id, number]));
  return (
    <Modal isOpen onClose={onClose} title={`Version ${number} and the saved draft`} size="full">
      {version.data ? (
        <ContentComparison before={version.data} after={draft} />
      ) : version.error ? (
        <LoadError
          what="the version"
          message={describeError(version.error)}
          onRetry={version.reload}
        />
      ) : (
        <LoadingRows what="the version" />
      )}
    </Modal>
  );
}

function PublishDialog({
  blueprint,
  api,
  onDone,
  onClose,
}: {
  blueprint: ManagedBlueprint;
  api: Authoring;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const [notes, setNotes] = useState("");
  const needsApproval = blueprint.publishNeedsApproval;
  const next = Math.max(0, ...blueprint.versions.map(({ number }) => number)) + 1;
  const isShared = !blueprint.sharing || isSharedWithAnyone(blueprint);
  return (
    <ActionDialog
      title={`Publish version ${next}`}
      submitLabel={needsApproval ? "Request approval" : "Publish"}
      onSubmit={async () => {
        await api.publish(blueprint.id, {
          revision: blueprint.revision,
          notes: notes.trim() || undefined,
        });
        await onDone();
      }}
      onClose={onClose}
    >
      <p className="text-sm text-content">
        {needsApproval
          ? "A second person has to approve the version before it is offered."
          : "New stacks get this version at once."}{" "}
        A version cannot be changed later. Stacks that exist stay as they are.
      </p>
      {!isShared && (
        <p className="text-sm text-content">
          The blueprint is not shared with a tenant yet, so nobody can deploy it.
        </p>
      )}
      <Textarea
        label="What is new (optional)"
        aria-label="What is new (optional)"
        helperText="Users see it with the version."
        rows={3}
        maxLength={2000}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        fullWidth
      />
    </ActionDialog>
  );
}

const isSharedWithAnyone = ({ sharing }: ManagedBlueprint) =>
  Boolean(sharing?.allTenants || sharing?.tenantIds.length);

const isOffered = (blueprint: ManagedBlueprint, version: VersionSummary) =>
  version.number === blueprint.versions.find(({ retired }) => !retired)?.number;

function Versions({
  blueprint,
  onCompare,
  onRetire,
  onRestore,
}: {
  blueprint: ManagedBlueprint;
  onCompare: (number: number) => void;
  onRetire: (number: number) => void;
  onRestore: (number: number) => void;
}) {
  const rows = blueprint.versions.map((version) => ({
    ...version,
    id: String(version.number),
    name: `Version ${version.number}`,
  }));
  return (
    <ResourceTable
      what="versions"
      loaded={{ data: rows, loaded: true, error: null, reload: async () => {} }}
      filterPlaceholder="Search by note"
      emptyMessage="No version is published yet"
      columns={[
        {
          key: "name",
          header: "Version",
          cell: (row) => <span className="font-medium text-content">{row.name}</span>,
        },
        {
          key: "status",
          header: "Status",
          cell: (row) =>
            row.retired ? (
              <Badge>Retired</Badge>
            ) : isOffered(blueprint, row) ? (
              <Badge variant="success">Offered</Badge>
            ) : (
              <Badge variant="secondary">Older</Badge>
            ),
        },
        { key: "notes", header: "What is new", cell: (row) => row.notes || "—" },
        {
          key: "publishedAt",
          header: "Published",
          cell: (row) =>
            [formatDetailDate(row.publishedAt), row.publishedBy].filter(Boolean).join(", "),
        },
      ]}
      actions={(row) => [
        { label: "Compare with the draft", onClick: () => onCompare(row.number) },
        row.retired
          ? { label: "Bring back", onClick: () => onRestore(row.number) }
          : { label: "Retire", variant: "danger", onClick: () => onRetire(row.number) },
      ]}
    />
  );
}

type Dialog =
  | { kind: "publish" | "delete" }
  | { kind: "compare" | "retire" | "restore"; number: number }
  | { kind: "preview"; form: BlueprintForm };

/** One blueprint that the platform or a tenant publishes: its draft, versions and tenants. */
export function ManagedBlueprintPage({
  id,
  tenantId,
  backHref,
}: {
  id: string;
  /** Null for a blueprint of the platform. */
  tenantId: string | null;
  backHref: string;
}) {
  const router = useRouter();
  const api = useMemo(() => authoring(tenantId), [tenantId]);
  const loaded = useLoaded(useCallback(() => api.get(id), [api, id]));
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  /** Raised to throw away what was typed. */
  const [resets, setResets] = useState(0);
  const close = () => setDialog(null);

  return (
    <DetailPage
      what="blueprint"
      backHref={backHref}
      backLabel="published blueprints"
      loaded={loaded}
    >
      {(blueprint) => {
        const offered = blueprint.versions.find(({ retired }) => !retired)?.number;
        const waiting = blueprint.waitingRequestId;
        return (
          <>
            <ContentPageHeader
              title={blueprint.name}
              actions={
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setDialog({ kind: "delete" })}>
                    Delete
                  </Button>
                  <Button
                    disabled={isDirty || Boolean(waiting)}
                    title={
                      isDirty
                        ? "Save the draft first"
                        : waiting
                          ? "A version waits for approval"
                          : undefined
                    }
                    onClick={() => setDialog({ kind: "publish" })}
                  >
                    Publish
                  </Button>
                </div>
              }
            />
            <p className="mb-6 break-words text-sm text-console-muted">
              {[
                offered ? `Version ${offered} is offered` : "Nothing is offered yet",
                blueprint.sharing &&
                  (blueprint.sharing.allTenants
                    ? "Shared with all tenants"
                    : `Shared with tenants: ${blueprint.sharing.tenantIds.length}`),
                `Stacks: ${blueprint.stacks}`,
                `Draft saved ${formatDetailDate(blueprint.updatedAt)}${
                  blueprint.updatedBy ? ` by ${blueprint.updatedBy}` : ""
                }`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {waiting && (
              <p
                role="status"
                className="mb-6 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-content"
              >
                A version waits for approval. If you save the draft again, the version cannot be
                approved any more.{" "}
                <Link
                  href={`${tenantId ? "/tenant/requests" : "/system/approvals"}/${waiting}`}
                  className="font-medium text-accent-ink hover:underline"
                >
                  Open the request
                </Link>
              </p>
            )}
            <Tabs
              variant="underline"
              tabs={[
                {
                  id: "draft",
                  label: "Draft",
                  content: (
                    <DraftEditor
                      key={`${blueprint.revision}-${resets}`}
                      blueprint={blueprint}
                      onSave={(draft) => api.save(id, draft)}
                      onSaved={loaded.reload}
                      onDiscard={async () => {
                        await loaded.reload();
                        setResets((count) => count + 1);
                      }}
                      onDirtyChange={setIsDirty}
                      onPreview={(form) => setDialog({ kind: "preview", form })}
                    />
                  ),
                },
                {
                  id: "versions",
                  label: "Versions",
                  badge: blueprint.versions.length,
                  content: (
                    <Versions
                      blueprint={blueprint}
                      onCompare={(number) => setDialog({ kind: "compare", number })}
                      onRetire={(number) => setDialog({ kind: "retire", number })}
                      onRestore={(number) => setDialog({ kind: "restore", number })}
                    />
                  ),
                },
                ...(blueprint.sharing
                  ? [
                      {
                        id: "sharing",
                        label: "Sharing",
                        content: (
                          <SharingEditor
                            id={id}
                            sharing={blueprint.sharing}
                            onSaved={loaded.reload}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />

            {dialog?.kind === "publish" && (
              <PublishDialog
                blueprint={blueprint}
                api={api}
                onDone={loaded.reload}
                onClose={close}
              />
            )}
            {dialog?.kind === "preview" && (
              <PreviewDialog inputs={blueprint.inputs} form={dialog.form} onClose={close} />
            )}
            {dialog?.kind === "compare" && (
              <CompareDialog
                api={api}
                id={id}
                number={dialog.number}
                draft={blueprint}
                onClose={close}
              />
            )}
            {dialog?.kind === "retire" && (
              <ActionDialog
                title={`Retire version ${dialog.number}?`}
                submitLabel="Retire"
                danger
                onSubmit={async () => {
                  await api.retire(id, dialog.number);
                  await loaded.reload();
                }}
                onClose={close}
              >
                <p className="text-sm text-content">
                  It is not offered any more. New stacks get the newest version that is left. Stacks
                  that exist stay as they are.
                </p>
              </ActionDialog>
            )}
            {dialog?.kind === "restore" && (
              <ActionDialog
                title={`Bring version ${dialog.number} back?`}
                submitLabel="Bring back"
                onSubmit={async () => {
                  await api.restore(id, dialog.number);
                  await loaded.reload();
                }}
                onClose={close}
              >
                <p className="text-sm text-content">
                  New stacks get the newest version that is not retired.
                </p>
              </ActionDialog>
            )}
            {dialog?.kind === "delete" && (
              <ActionDialog
                title="Delete published blueprint?"
                submitLabel="Delete"
                danger
                onSubmit={async () => {
                  await api.remove(id);
                  router.push(backHref);
                }}
                onClose={close}
              >
                <p className="text-sm text-content">
                  {blueprint.name} is deleted with its draft and all its versions. This is only
                  possible while no stack or VM from it exists.
                </p>
              </ActionDialog>
            )}
          </>
        );
      }}
    </DetailPage>
  );
}
