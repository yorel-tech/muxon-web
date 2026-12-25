"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/molecules/modal";
import { Button } from "@/components/ui/atoms/button";
import { FormError } from "@/components/blueprint/FormError";
import { deleteBlueprint } from "@/lib/api/blueprints";
import type { Blueprint } from "@/types/blueprint";

export interface DeleteBlueprintModalProps {
  onClose: () => void;
  onDeleted: () => void;
  tenantId: string;
  blueprint: Blueprint;
}

export function DeleteBlueprintModal({
  onClose,
  onDeleted,
  tenantId,
  blueprint,
}: DeleteBlueprintModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    if (!deleting) onClose();
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteBlueprint(tenantId, blueprint.id);
      onDeleted();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete the blueprint");
      setDeleting(false);
    }
  };

  return (
    <Modal isOpen onClose={handleClose} title="Delete blueprint" size="md">
      <div className="space-y-4">
        <p className="text-sm text-content-secondary">
          Delete <strong>{blueprint.name}</strong>? Stacks and VMs that were deployed from it stay.
        </p>
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={handleClose} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void handleDelete()} disabled={deleting}>
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
