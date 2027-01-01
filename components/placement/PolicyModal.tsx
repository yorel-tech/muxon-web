"use client";

import { useEffect, useState } from "react";
import { ChoiceList } from "@/components/placement/ChoiceList";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { describeError } from "@/lib/networking";
import {
  describePreview,
  OS_TYPES,
  placementPolicies,
  policyProblem,
  previewPolicy,
  type DeviceType,
  type HostGroup,
  type Named,
  type PlacementPolicy,
  type PlacementPolicyInput,
} from "@/lib/placement";

const TYPING_PAUSE_MS = 300;

const NEW_POLICY: PlacementPolicyInput = {
  name: "",
  hostGroupId: "",
  effect: "RUN_ON",
  strength: "REQUIRED",
  exclusive: false,
  osTypes: [],
  tenantIds: [],
  templateIds: [],
  deviceTypeIds: [],
};

const ids = (items: Named[]) => items.map(({ id }) => id);
const options = (items: Named[]) =>
  items.map(({ id, name }) => ({ value: id, label: name ?? "(deleted)" }));
/** The choices, with those that the policy has already and that are not offered any more. */
const withChosen = (choices: Named[], chosen: Named[] = []) => [
  ...choices,
  ...chosen.filter(({ id }) => !choices.some((choice) => choice.id === id)),
];

/** Adds or changes a placement policy. Mount it to open it. */
export function PolicyModal({
  datacenterId,
  policy,
  hostGroups,
  deviceTypes,
  choices,
  onClose,
  onSaved,
}: {
  datacenterId: string;
  /** The policy to change, or null to add one. */
  policy: PlacementPolicy | null;
  hostGroups: HostGroup[];
  deviceTypes: DeviceType[];
  choices: { tenants: Named[]; templates: Named[] };
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<PlacementPolicyInput>(() =>
    policy
      ? {
          name: policy.name,
          description: policy.description,
          hostGroupId: policy.hostGroup.id,
          effect: policy.effect,
          strength: policy.strength,
          exclusive: policy.exclusive,
          osTypes: policy.osTypes,
          tenantIds: ids(policy.tenants),
          templateIds: ids(policy.templates),
          deviceTypeIds: ids(policy.deviceTypes),
        }
      : NEW_POLICY
  );
  const change = (values: Partial<PlacementPolicyInput>) =>
    setForm((all) => ({ ...all, ...values }));
  const [preview, setPreview] = useState<{ text: string; isError: boolean } | null>(null);

  // The name has no say in what the policy applies to, so the preview does not wait for one.
  const asked = { ...form, name: "preview", description: null };
  const key = policyProblem(asked) ? null : JSON.stringify(asked);
  const policyId = policy?.id ?? null;
  useEffect(() => {
    setPreview(null);
    if (!key) return;
    let current = true;
    const timer = setTimeout(async () => {
      let next;
      try {
        next = {
          text: describePreview(await previewPolicy(datacenterId, policyId, JSON.parse(key))),
          isError: false,
        };
      } catch (e) {
        next = { text: describeError(e), isError: true };
      }
      if (current) setPreview(next);
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [datacenterId, policyId, key]);

  const submit = async () => {
    const problem = policyProblem(form);
    if (problem) return problem;
    await placementPolicies.save(datacenterId, policyId, { ...form, name: form.name.trim() });
    await onSaved();
  };

  return (
    <ActionDialog
      title={policy ? `Edit ${policy.name}` : "New placement policy"}
      submitLabel={policy ? "Save" : "Create policy"}
      size="lg"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField label="Name" value={form.name} onChange={(name) => change({ name })} />
      <TextField
        label="Description (optional)"
        value={form.description ?? ""}
        onChange={(description) => change({ description: description || null })}
      />
      <div className="space-y-4 border-t border-console-separator pt-4">
        <p className="text-sm text-console-muted">
          Which VMs it is for. A VM has to match every kind of condition that you use.
        </p>
        <ChoiceList
          label="Operating system"
          options={OS_TYPES}
          value={form.osTypes}
          onChange={(osTypes) => change({ osTypes })}
        />
        <ChoiceList
          label="Devices"
          options={options(deviceTypes)}
          value={form.deviceTypeIds}
          onChange={(deviceTypeIds) => change({ deviceTypeIds })}
        />
        <ChoiceList
          label="Tenants"
          options={options(withChosen(choices.tenants, policy?.tenants))}
          value={form.tenantIds}
          onChange={(tenantIds) => change({ tenantIds })}
        />
        <ChoiceList
          label="Templates"
          options={options(withChosen(choices.templates, policy?.templates))}
          value={form.templateIds}
          onChange={(templateIds) => change({ templateIds })}
        />
      </div>
      <div className="grid gap-3 border-t border-console-separator pt-4 sm:grid-cols-2">
        <SelectField
          label="Where"
          value={form.effect}
          onChange={(effect) =>
            change({ effect, exclusive: effect === "RUN_ON" && form.exclusive })
          }
          options={[
            { value: "RUN_ON", label: "Run on the host group" },
            { value: "KEEP_OFF", label: "Keep off the host group" },
          ]}
        />
        <SelectField
          label="Host group"
          value={form.hostGroupId}
          onChange={(hostGroupId) => change({ hostGroupId })}
          placeholder="Select a host group"
          options={hostGroups.map(({ id, name, nodes }) => ({
            value: id,
            label: `${name} (${nodes.length} ${nodes.length === 1 ? "node" : "nodes"})`,
          }))}
        />
        <SelectField
          label="How strict"
          value={form.strength}
          onChange={(strength) => change({ strength })}
          options={[
            { value: "REQUIRED", label: "Always" },
            { value: "PREFERRED", label: "When possible" },
          ]}
          helperText={
            form.strength === "REQUIRED"
              ? "A new VM that finds no such node is refused."
              : "A new VM that finds no such node goes to another one."
          }
        />
      </div>
      {form.effect === "RUN_ON" && (
        <Checkbox
          label="Keep all other VMs off this host group"
          checked={form.exclusive}
          onChange={(event) => change({ exclusive: event.target.checked })}
        />
      )}
      {preview && (
        <p
          role={preview.isError ? "alert" : "status"}
          className={`rounded-lg px-3 py-2 text-sm ${
            preview.isError ? "bg-error-100 text-error-700" : "bg-accent-soft text-content"
          }`}
        >
          {preview.text}
        </p>
      )}
    </ActionDialog>
  );
}
