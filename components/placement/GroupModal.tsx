"use client";

import { useState } from "react";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { savePlacementGroup, type PlacementGroup, type PlacementGroupInput } from "@/lib/placement";

/** Adds or changes a placement group. */
export function GroupModal({
  tenantId,
  datacenters,
  group,
  onClose,
  onSaved,
}: {
  tenantId: string;
  datacenters: { id: string; name: string }[];
  /** The group to change with its datacenter, or null to add one. */
  group: (PlacementGroup & { datacenterId: string }) | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [datacenterId, setDatacenterId] = useState(group?.datacenterId ?? datacenters[0]?.id ?? "");
  const [form, setForm] = useState<PlacementGroupInput>({
    name: group?.name ?? "",
    rule: group?.rule ?? "APART",
    strength: group?.strength ?? "PREFERRED",
  });
  const change = (values: Partial<PlacementGroupInput>) =>
    setForm((all) => ({ ...all, ...values }));

  return (
    <ActionDialog
      title={group ? `Edit ${group.name}` : "New placement group"}
      submitLabel={group ? "Save" : "Create group"}
      onSubmit={async () => {
        if (!form.name.trim()) return "Enter a name.";
        await savePlacementGroup(tenantId, datacenterId, group?.id ?? null, {
          ...form,
          name: form.name.trim(),
        });
        await onSaved();
      }}
      onClose={onClose}
    >
      <TextField label="Name" value={form.name} onChange={(name) => change({ name })} />
      {!group && (
        <SelectField
          label="Datacenter"
          value={datacenterId}
          onChange={setDatacenterId}
          options={datacenters.map(({ id, name }) => ({ value: id, label: name }))}
        />
      )}
      <SelectField
        label="Rule"
        value={form.rule}
        onChange={(rule) => change({ rule })}
        options={[
          { value: "APART", label: "Keep the VMs on different servers" },
          { value: "TOGETHER", label: "Keep the VMs on one server" },
        ]}
        helperText={
          form.rule === "APART"
            ? "For VMs that stand in for each other, so that one failed server does not stop them all."
            : "For VMs that send each other much data."
        }
      />
      <SelectField
        label="How strict"
        value={form.strength}
        onChange={(strength) => change({ strength })}
        options={[
          { value: "PREFERRED", label: "When possible" },
          { value: "REQUIRED", label: "Always" },
        ]}
        helperText={
          form.strength === "REQUIRED"
            ? "A new VM that cannot follow the rule is refused."
            : "A new VM that cannot follow the rule is created anyway."
        }
      />
      {group && group.vms.length > 0 && (
        <p className="text-sm text-console-muted">The VMs in the group stay where they are.</p>
      )}
    </ActionDialog>
  );
}
