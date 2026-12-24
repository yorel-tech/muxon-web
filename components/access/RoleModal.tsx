"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { Modal } from "@/components/ui/molecules/modal";
import type { PermissionInfo, RoleDetail } from "@/lib/access";
import { apiPost, apiPut } from "@/lib/api";

const SCOPES = [
  { value: "tenant_global", label: "Tenant role (given to someone in a tenant)" },
  { value: "system", label: "Platform role (given to a system user)" },
];

export interface RoleModalProps {
  /** The custom role to change, or null to create one. */
  role: RoleDetail | null;
  /** A role to start a new one from. */
  template?: RoleDetail;
  permissions: PermissionInfo[];
  onClose: () => void;
  onSaved: () => void;
}

/** Creates or changes a custom role. Mount it to open it. */
export function RoleModal({ role, template, permissions, onClose, onSaved }: RoleModalProps) {
  const source = role ?? template;
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(source?.description ?? "");
  const [scopeType, setScopeType] = useState<string>(source?.scopeType ?? "tenant_global");
  const [selected, setSelected] = useState<string[]>(source?.permissions ?? []);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A tenant role cannot hold permissions that only mean something for the whole platform.
  const offered = permissions.filter((p) => scopeType === "system" || p.scope !== "system");
  const chosen = selected.filter((action) => offered.some((p) => p.action === action));

  const toggle = (action: string) =>
    setSelected((all) =>
      all.includes(action) ? all.filter((a) => a !== action) : [...all, action]
    );

  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      if (role) {
        await apiPut(`/api/v1/roles/${role.id}`, { description, permissions: chosen });
      } else {
        await apiPost("/api/v1/roles", {
          name: name.trim(),
          description,
          scopeType,
          permissions: chosen,
        });
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save the role");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      size="xl"
      onClose={isSaving ? () => {} : onClose}
      title={role ? `Edit ${role.name}` : "New role"}
    >
      <div className="space-y-4">
        {!role && (
          <>
            <Input
              label="Name"
              fullWidth
              placeholder="e.g. vm-viewer"
              value={name}
              onChange={(e) => setName(e.target.value)}
              helperText="The name cannot be changed later."
            />
            <Select
              label="Kind"
              fullWidth
              value={scopeType}
              onChange={setScopeType}
              options={SCOPES}
            />
          </>
        )}
        <Input
          label="Description"
          fullWidth
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-content-secondary">
            Permissions ({chosen.length} chosen)
          </legend>
          <ul className="max-h-64 divide-y divide-console-separator overflow-y-auto rounded-lg border border-panel">
            {offered.map((permission) => (
              <li key={permission.action}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-sunken">
                  <input
                    type="checkbox"
                    checked={chosen.includes(permission.action)}
                    onChange={() => toggle(permission.action)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-content">
                      {permission.action}
                    </span>
                    <span className="block text-xs text-console-muted">
                      {permission.description}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={isSaving || chosen.length === 0 || (!role && !name.trim())}
          >
            {isSaving ? "Saving…" : role ? "Save" : "Create role"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
