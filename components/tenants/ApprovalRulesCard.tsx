"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { Input } from "@/components/ui/atoms/input";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { apiGet } from "@/lib/api";
import {
  fetchAllContentItems,
  fetchPlatformContentLibraries,
  fetchTenantContentLibraries,
} from "@/lib/api/content-library";
import {
  APPROVER_OPTIONS,
  APPROVERS,
  deleteApprovalRule,
  describeRule,
  fetchApprovalRules,
  fetchRuleBlueprints,
  saveApprovalRule,
  toRuleForm,
  toRuleInput,
  type ApprovalRule,
  type RuleForm,
} from "@/lib/approvals";
import { useProductInfo } from "@/lib/product-info-context";
import { PUBLISHED_BLUEPRINTS } from "@/lib/published-blueprints";
import type { PriceList } from "@/lib/showback";
import { useLoaded } from "@/lib/use-loaded";
import type { ContentItemRow } from "@/types/content-library";

interface Choice {
  id: string;
  label: string;
}

/** The VM templates that the tenant's users can pick: the platform's and the tenant's own. */
async function fetchTemplates(tenantId: string): Promise<Choice[]> {
  const inLibraries = async (
    scope: "platform" | "tenant",
    list: Promise<{ items?: { id: string; name: string }[] }>
  ) => {
    const libraries = (await list).items ?? [];
    const items = await Promise.all(
      libraries.map(async (library) =>
        (await fetchAllContentItems(scope, library.id, tenantId)).map((item) => ({ item, library }))
      )
    );
    return items.flat();
  };
  const found = await Promise.allSettled([
    inLibraries("platform", fetchPlatformContentLibraries()),
    inLibraries("tenant", fetchTenantContentLibraries(tenantId)),
  ]);
  const isTemplate = (item: ContentItemRow) => item.contentType?.toLowerCase() === "vm_template";
  const templates = new Map<string, Choice>();
  for (const { item, library } of found.flatMap((part) =>
    part.status === "fulfilled" ? part.value : []
  )) {
    if (isTemplate(item)) {
      templates.set(item.id, { id: item.id, label: `${item.name} (${library.name})` });
    }
  }
  return [...templates.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** The currency of today's prices, or null while none apply. */
async function fetchCurrency(): Promise<string | null> {
  const lists = await apiGet<PriceList[]>("/api/v1/price-lists");
  return lists.find(({ status }) => status === "CURRENT")?.currency ?? null;
}

/** Items to tick, or nothing when there are none. */
function Choices({
  legend,
  choices,
  chosen,
  onChange,
}: {
  legend: string;
  choices: Choice[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  if (choices.length === 0) return null;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-content-secondary">{legend}</legend>
      <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-panel p-3">
        {choices.map(({ id, label }) => (
          <Checkbox
            key={id}
            size="sm"
            label={label}
            checked={chosen.includes(id)}
            onChange={(event) =>
              onChange(
                event.target.checked ? [...chosen, id] : chosen.filter((other) => other !== id)
              )
            }
          />
        ))}
      </div>
    </fieldset>
  );
}

function RuleDialog({
  tenantId,
  rule,
  onSaved,
  onClose,
}: {
  tenantId: string;
  rule: ApprovalRule | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<RuleForm>(() => toRuleForm(rule));
  const loadTemplates = useCallback(() => fetchTemplates(tenantId), [tenantId]);
  const templates = useLoaded(loadTemplates);
  const currency = useLoaded(fetchCurrency);
  const hasPublished = useProductInfo().hasCapability(PUBLISHED_BLUEPRINTS);
  const loadBlueprints = useCallback(() => fetchRuleBlueprints(tenantId), [tenantId]);
  const blueprints = useLoaded(hasPublished ? loadBlueprints : null);
  const set = (values: Partial<RuleForm>) => setForm((previous) => ({ ...previous, ...values }));

  const limit = (key: "cpus" | "memoryGb" | "storageGb", label: string) => (
    <Input
      label={label}
      aria-label={label}
      type="number"
      min={0}
      placeholder="Any"
      value={form[key]}
      onChange={(event) => set({ [key]: event.target.value })}
      fullWidth
    />
  );

  // Templates of the rule that the lists do not show must not get lost when it is saved.
  const listed = new Set(templates.data?.map(({ id }) => id));
  const choices = [
    ...(templates.data ?? []),
    ...(templates.loaded ? (rule?.templates ?? []) : [])
      .filter(({ id, name }) => name != null && !listed.has(id))
      .map(({ id, name }) => ({ id, label: name! })),
  ];

  return (
    <ActionDialog
      title={rule ? "Edit approval rule" : "Add approval rule"}
      submitLabel={rule ? "Save" : "Add rule"}
      size="lg"
      onSubmit={async () => {
        const input = toRuleInput(tenantId, form);
        if (typeof input === "string") return input;
        await saveApprovalRule(input, rule?.id);
        onSaved();
      }}
      onClose={onClose}
    >
      <TextField label="Name" value={form.name} onChange={(name) => set({ name })} />
      <SelectField
        label="Who approves"
        value={form.approver}
        onChange={(approver) => set({ approver })}
        options={APPROVER_OPTIONS}
        helperText={
          form.approver === "TENANT"
            ? "Tenant administrators, and users whose role can approve. Platform administrators can help out."
            : undefined
        }
      />
      <p className="text-sm text-console-muted">
        A request waits when it meets any of these. Existing VMs count only when the value goes up.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {limit("cpus", "More vCPUs per VM than")}
        {limit("memoryGb", "More GB of memory per VM than")}
        {limit("storageGb", "More GB of storage per VM than")}
        <Input
          label={`Higher monthly cost than${currency.data ? ` (${currency.data})` : ""}`}
          aria-label="Higher monthly cost than"
          type="number"
          min={0}
          step="any"
          placeholder="Any"
          value={form.monthlyCost}
          disabled={!currency.data}
          helperText={
            rule?.currency && currency.data && rule.currency !== currency.data
              ? `This limit was set in ${rule.currency}.`
              : undefined
          }
          onChange={(event) => set({ monthlyCost: event.target.value })}
          fullWidth
        />
      </div>
      {currency.loaded && !currency.data && (
        <p className="text-sm text-console-muted">
          A cost limit needs prices. Add a{" "}
          <Link href="/system/price-lists" className="font-medium text-accent-ink hover:underline">
            price list
          </Link>{" "}
          that applies today first.
        </p>
      )}
      <Choices
        legend="New VMs from these templates"
        choices={choices}
        chosen={form.templateIds}
        onChange={(templateIds) => set({ templateIds })}
      />
      <Choices
        legend="Stacks from these published blueprints"
        choices={(blueprints.data ?? []).map(({ id, name, owner }) => ({
          id,
          label: owner === "PLATFORM" ? `${name} (platform)` : name,
        }))}
        chosen={form.blueprintIds}
        onChange={(blueprintIds) => set({ blueprintIds })}
      />
    </ActionDialog>
  );
}

/** Which requests of a tenant wait until someone approves them. Enterprise only. */
export function ApprovalRulesCard({ tenantId }: { tenantId: string }) {
  const load = useCallback(() => fetchApprovalRules(tenantId), [tenantId]);
  const rules = useLoaded(load);
  const [editing, setEditing] = useState<{ rule: ApprovalRule | null } | null>(null);
  const [deleting, setDeleting] = useState<ApprovalRule | null>(null);

  return (
    <>
      <TableIntro
        text="New and larger VMs that meet one of these rules wait until someone approves them. Without rules, nothing waits. Renewals of expiry dates are on the Leases tab."
        action={
          <Button leftIcon={<Plus size={16} />} onClick={() => setEditing({ rule: null })}>
            Add rule
          </Button>
        }
      />
      <ResourceTable
        what="approval rules"
        loaded={rules}
        filterPlaceholder="Search by name"
        emptyMessage="No approval rules yet"
        columns={[
          {
            key: "name",
            header: "Name",
            sortable: true,
            cell: (row) => <span className="font-medium text-content">{row.name}</span>,
          },
          { key: "conditions", header: "What waits", cell: describeRule },
          { key: "approver", header: "Who approves", cell: (row) => APPROVERS[row.approver] },
        ]}
        actions={(row) => [
          { label: "Edit", onClick: () => setEditing({ rule: row }) },
          { label: "Delete", variant: "danger", onClick: () => setDeleting(row) },
        ]}
      />
      {editing && (
        <RuleDialog
          tenantId={tenantId}
          rule={editing.rule}
          onSaved={() => void rules.reload()}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ActionDialog
          title="Delete approval rule?"
          submitLabel="Delete"
          danger
          onSubmit={async () => {
            await deleteApprovalRule(deleting.id);
            void rules.reload();
          }}
          onClose={() => setDeleting(null)}
        >
          <p className="text-sm text-content">
            {deleting.name} no longer holds new requests. Requests that already wait keep waiting.
          </p>
        </ActionDialog>
      )}
    </>
  );
}
