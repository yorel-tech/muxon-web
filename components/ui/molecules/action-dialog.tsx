"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Modal, type ModalProps } from "@/components/ui/molecules/modal";
import { describeError } from "@/lib/networking";

export interface ActionDialogProps {
  title: string;
  submitLabel: string;
  /** Red button, for an action that removes something. */
  danger?: boolean;
  submitDisabled?: boolean;
  size?: ModalProps["size"];
  /** Does the work. A returned text is what is wrong with the input, and keeps the dialog open. */
  onSubmit: () => Promise<string | void>;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog that does one thing: it stays open and says why when that fails, and closes when done. */
export function ActionDialog({
  title,
  submitLabel,
  danger = false,
  submitDisabled = false,
  size = "md",
  onSubmit,
  onClose,
  children,
}: ActionDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || submitDisabled) return;
    setBusy(true);
    setError(null);
    try {
      const problem = await onSubmit();
      if (!problem) {
        onClose();
        return;
      }
      setError(problem);
    } catch (cause) {
      setError(describeError(cause));
    }
    setBusy(false);
  };

  return (
    <Modal isOpen onClose={() => !busy && onClose()} title={title} size={size}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {children}
        {error && (
          <p
            role="alert"
            className="break-words rounded-lg bg-error-100 px-3 py-2 text-sm text-error-700"
          >
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? "danger" : "primary"}
            isLoading={busy}
            disabled={submitDisabled}
          >
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
