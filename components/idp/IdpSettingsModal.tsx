"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { fetchIdpSettings, saveIdpSettings, type IdpSettings } from "@/lib/idp";

export interface IdpSettingsModalProps {
  onClose: () => void;
  onSaved: () => void;
}

/** Sets up or edits the one identity provider that Muxon has. Mount it to open it. */
export function IdpSettingsModal({ onClose, onSaved }: IdpSettingsModalProps) {
  const [saved, setSaved] = useState<IdpSettings | null>(null);
  const [form, setForm] = useState<IdpSettings>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = async () => {
    setLoadError(null);
    try {
      const settings = await fetchIdpSettings();
      setSaved(settings);
      setForm({ ...settings, clientSecret: "" });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const isNew = saved !== null && !saved.name;
  const update = (patch: IdpSettings) => setForm((f) => ({ ...f, ...patch }));
  const isComplete =
    form.name?.trim() &&
    form.issuerUrl?.trim() &&
    form.clientId?.trim() &&
    (!isNew || form.clientSecret);

  const handleSave = async () => {
    const issuerUrl = form.issuerUrl?.trim();
    if (
      saved?.issuerUrl &&
      issuerUrl !== saved.issuerUrl &&
      !window.confirm(
        "Muxon only accepts sign-ins from the issuer URL. If the new one is wrong, everyone is locked out, including you. Change it?"
      )
    ) {
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      await saveIdpSettings({
        ...form,
        name: form.name?.trim(),
        issuerUrl,
        clientId: form.clientId?.trim(),
        enabled: isNew ? true : form.enabled,
        // These belong to the old issuer. Left out, the backend finds the new issuer's own.
        ...(issuerUrl !== saved?.issuerUrl && {
          jwksUri: undefined,
          userinfoEndpoint: undefined,
        }),
      });
      onSaved();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to save");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={isSaving ? () => {} : onClose}
      title={isNew ? "Set up identity provider" : "Edit identity provider"}
    >
      {loadError ? (
        <LoadError what="the identity provider" message={loadError} onRetry={load} />
      ) : !saved ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
        </div>
      ) : (
        <div className="space-y-4">
          <Input
            label="Name"
            fullWidth
            placeholder="Keycloak"
            value={form.name ?? ""}
            onChange={(e) => update({ name: e.target.value })}
          />
          <Input
            label="Issuer URL"
            fullWidth
            placeholder="https://keycloak.example.com/realms/muxon"
            helperText="Muxon only accepts sign-ins from this address."
            value={form.issuerUrl ?? ""}
            onChange={(e) => update({ issuerUrl: e.target.value })}
          />
          <Input
            label="Client ID"
            fullWidth
            value={form.clientId ?? ""}
            onChange={(e) => update({ clientId: e.target.value })}
          />
          <Input
            label="Client secret"
            type="password"
            fullWidth
            helperText={isNew ? undefined : "Leave empty to keep the current secret."}
            value={form.clientSecret ?? ""}
            onChange={(e) => update({ clientSecret: e.target.value })}
          />
          <Input
            label="Scopes"
            fullWidth
            placeholder="openid,profile,email"
            value={form.scopes ?? ""}
            onChange={(e) => update({ scopes: e.target.value })}
          />
          {saveError && (
            <p role="alert" className="text-sm text-error-600">
              {saveError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isSaving || !isComplete}>
              {isSaving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
