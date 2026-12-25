"use client";

import { useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Textarea } from "@/components/ui/atoms/textarea";
import { Modal } from "@/components/ui/molecules/modal";
import { ApiError } from "@/lib/api";
import { uploadLicense, type EnterpriseLicense } from "@/lib/license";

const MAX_FILE_BYTES = 16 * 1024;

export interface LicenseUploadModalProps {
  onClose: () => void;
  onUploaded: (license: EnterpriseLicense) => void;
}

/** Installs a license from a file or from pasted text. Mount it to open it. */
export function LicenseUploadModal({ onClose, onUploaded }: LicenseUploadModalProps) {
  const [text, setText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setText("");
      setError("This is not a Muxon license file");
      return;
    }
    setError(null);
    setText(await file.text());
  };

  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      onUploaded(await uploadLicense(text));
      onClose();
    } catch (e) {
      const detail = e instanceof ApiError ? e.detail : null;
      setError(detail ?? (e instanceof Error ? e.message : "Unknown error"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Install license">
      <div className="space-y-4">
        <p className="text-sm text-console-muted">
          Choose the license file you received, or paste its text. It replaces the current license.
        </p>
        <input
          type="file"
          accept=".json,.lic,.license,application/json"
          aria-label="License file"
          onChange={chooseFile}
          className="block w-full text-sm text-content-secondary file:mr-3 file:rounded-lg file:border file:border-solid file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-content"
        />
        <Textarea
          fullWidth
          rows={8}
          aria-label="License text"
          placeholder="License text"
          className="font-mono text-xs"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={isSaving} disabled={!text.trim()}>
            Install
          </Button>
        </div>
      </div>
    </Modal>
  );
}
