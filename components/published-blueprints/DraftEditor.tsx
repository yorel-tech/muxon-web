"use client";

import { useEffect, useState } from "react";
import { FormEditor } from "@/components/published-blueprints/FormEditor";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { Textarea } from "@/components/ui/atoms/textarea";
import { TextField } from "@/components/ui/molecules/form-fields";
import { describeError } from "@/lib/networking";
import { VM_ACTIONS } from "@/lib/vm-actions";
import type { BlueprintDraft, BlueprintForm, ManagedBlueprint } from "@/types/published-blueprint";

/** Edits the draft. It keeps what was typed until the draft is saved or the changes are discarded. */
export function DraftEditor({
  blueprint,
  onSave,
  onSaved,
  onDiscard,
  onDirtyChange,
  onPreview,
}: {
  blueprint: ManagedBlueprint;
  onSave: (draft: BlueprintDraft) => Promise<unknown>;
  onSaved: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onDirtyChange: (isDirty: boolean) => void;
  onPreview: (form: BlueprintForm) => void;
}) {
  const [draft, setDraft] = useState({
    name: blueprint.name,
    description: blueprint.description ?? "",
    definition: blueprint.definition,
    form: blueprint.form,
    allowedActions: blueprint.allowedActions,
  });
  const [isDirty, setIsDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onDirtyChange(isDirty);
    return () => onDirtyChange(false);
  }, [isDirty, onDirtyChange]);

  const set = (values: Partial<typeof draft>) => {
    setDraft((previous) => ({ ...previous, ...values }));
    setIsDirty(true);
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      await onSave({
        ...draft,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        revision: blueprint.revision,
      });
      await onSaved();
    });

  const isDeleteClosed = !draft.allowedActions.includes("DELETE");

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Name" value={draft.name} onChange={(name) => set({ name })} />
            <TextField
              label="Description (optional)"
              value={draft.description}
              onChange={(description) => set({ description })}
            />
          </div>
          <Textarea
            label="Definition (YAML)"
            aria-label="Definition"
            value={draft.definition}
            onChange={(event) => set({ definition: event.target.value })}
            rows={22}
            fullWidth
            className="font-mono"
            helperText="The definition is checked when you save it. The names of VM templates are looked up when you publish it."
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Form for users</CardTitle>
        </CardHeader>
        <CardContent>
          <FormEditor
            form={draft.form}
            inputs={blueprint.inputs}
            onChange={(form) => set({ form })}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>What users may do with the VMs later</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {VM_ACTIONS.map(({ value, label }) => (
            <Checkbox
              key={value}
              size="sm"
              label={label}
              checked={draft.allowedActions.includes(value)}
              onChange={(event) =>
                set({
                  allowedActions: event.target.checked
                    ? [...draft.allowedActions, value]
                    : draft.allowedActions.filter((other) => other !== value),
                })
              }
            />
          ))}
          <p className="pt-2 text-sm text-console-muted">
            Users can always start, stop and restart the VMs, open the console and change the expiry
            date.
          </p>
          {isDeleteClosed && (
            <p role="status" className="text-sm text-content">
              {blueprint.owner === "PLATFORM"
                ? "Only administrators who manage published blueprints of the platform can then delete the VMs. "
                : "Only users who can publish blueprints in this tenant, and platform administrators, can then delete the VMs. "}
              Until someone does, or an expiry rule deletes them, the VMs use the quota of the
              tenant.
            </p>
          )}
        </CardContent>
      </Card>
      {error && (
        <p
          role="alert"
          className="break-words rounded-lg bg-error-100 px-3 py-2 text-sm text-error-700"
        >
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => onPreview(draft.form)}>
          Preview form
        </Button>
        {isDirty && (
          <Button variant="secondary" disabled={busy} onClick={() => void run(onDiscard)}>
            Discard changes
          </Button>
        )}
        <Button
          isLoading={busy}
          disabled={!isDirty || !draft.name.trim() || !draft.definition.trim()}
          onClick={() => void save()}
        >
          Save draft
        </Button>
      </div>
    </div>
  );
}
