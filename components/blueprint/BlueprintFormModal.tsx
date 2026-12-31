"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/molecules/modal";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Textarea } from "@/components/ui/atoms/textarea";
import { FormError } from "@/components/blueprint/FormError";
import { createBlueprint, updateBlueprint } from "@/lib/api/blueprints";
import type { Blueprint } from "@/types/blueprint";

export const STARTER_DEFINITION = `formatVersion: 1

# Asked for when someone deploys the blueprint.
inputs:
  servers:
    type: integer
    title: Number of web servers
    default: 2
    minimum: 1
    maximum: 5
  template:
    type: template
    title: VM template
  size:
    type: profile
    title: Compute profile
  network:
    type: subnet
    title: Subnet

resources:
  web:
    type: vm
    count: \${input.servers}
    template: \${input.template}
    profile: \${input.size}
    networks:
      - subnet: \${input.network}
`;

export interface BlueprintFormModalProps {
  onClose: () => void;
  onSaved: () => void;
  tenantId: string;
  /** The blueprint to edit. Without one, the form creates a blueprint. */
  blueprint?: Blueprint;
}

export function BlueprintFormModal({
  onClose,
  onSaved,
  tenantId,
  blueprint,
}: BlueprintFormModalProps) {
  const [name, setName] = useState(blueprint?.name ?? "");
  const [description, setDescription] = useState(blueprint?.description ?? "");
  const [definition, setDefinition] = useState(blueprint?.definition ?? STARTER_DEFINITION);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    const body = {
      name: name.trim(),
      description: description.trim() || undefined,
      definition,
    };
    try {
      if (blueprint) {
        await updateBlueprint(tenantId, blueprint.id, body);
      } else {
        await createBlueprint(tenantId, body);
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save the blueprint");
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={handleClose}
      title={blueprint ? "Edit blueprint" : "Create blueprint"}
      size="full"
      closeOnOverlayClick={false}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Name"
            aria-label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            fullWidth
            required
          />
          <Input
            label="Description (optional)"
            aria-label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            fullWidth
          />
        </div>
        <Textarea
          label="Definition (YAML)"
          aria-label="Definition"
          value={definition}
          onChange={(e) => setDefinition(e.target.value)}
          rows={22}
          fullWidth
          className="font-mono"
          helperText={
            blueprint
              ? "Stacks that were already deployed from this blueprint do not change."
              : "The definition is checked when you save it."
          }
        />
        <FormError message={error} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleSubmit()}
            disabled={submitting || !name.trim() || !definition.trim()}
          >
            {submitting ? "Saving…" : blueprint ? "Save" : "Create"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
