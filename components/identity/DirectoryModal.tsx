"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { Modal } from "@/components/ui/molecules/modal";
import {
  saveDirectory,
  testDirectory,
  type Directory,
  type DirectorySettings,
  type DirectoryType,
} from "@/lib/identity";

export interface DirectoryModalProps {
  directory: Directory;
  onClose: () => void;
  onSaved: () => void;
}

/** Connects Active Directory or an LDAP server, or changes the connection. Mount it to open it. */
export function DirectoryModal({ directory, onClose, onSaved }: DirectoryModalProps) {
  const [form, setForm] = useState<DirectorySettings>({
    type: directory.type ?? "active_directory",
    connectionUrl: directory.connectionUrl ?? "",
    startTls: directory.startTls ?? false,
    bindDn: directory.bindDn ?? "",
    bindPassword: "",
    usersDn: directory.usersDn ?? "",
    groupsDn: directory.groupsDn ?? "",
    usernameAttribute: directory.usernameAttribute ?? "",
    userFilter: directory.userFilter ?? "",
  });
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const update = (patch: Partial<DirectorySettings>) => {
    setForm((f) => ({ ...f, ...patch }));
    setResult(null);
  };

  // A stored password is only reused for the address it was entered for.
  const needsPassword =
    !directory.configured || form.connectionUrl.trim() !== directory.connectionUrl;
  const isComplete =
    form.connectionUrl.trim() &&
    form.bindDn.trim() &&
    form.usersDn.trim() &&
    (!needsPassword || form.bindPassword);

  const run = async (kind: "test" | "save") => {
    setBusy(kind);
    setResult(null);
    const settings = { ...form, bindPassword: form.bindPassword || undefined };
    try {
      if (kind === "test") {
        setResult(await testDirectory(settings));
      } else {
        await saveDirectory(settings);
        onSaved();
        onClose();
      }
    } catch (e) {
      setResult({ success: false, message: e instanceof Error ? e.message : "Failed" });
    } finally {
      setBusy(null);
    }
  };

  const text = (
    key: "connectionUrl" | "bindDn" | "usersDn" | "groupsDn" | "usernameAttribute" | "userFilter",
    label: string,
    placeholder: string,
    helperText?: string
  ) => (
    <Input
      label={label}
      fullWidth
      placeholder={placeholder}
      helperText={helperText}
      value={form[key] ?? ""}
      onChange={(e) => update({ [key]: e.target.value })}
    />
  );
  const ad = form.type === "active_directory";

  return (
    <Modal
      isOpen
      size="xl"
      onClose={busy ? () => {} : onClose}
      title={directory.configured ? "Edit directory" : "Connect a directory"}
    >
      <div className="space-y-4">
        <Select
          label="Type"
          fullWidth
          value={form.type}
          onChange={(type) => update({ type: type as DirectoryType })}
          options={[
            { value: "active_directory", label: "Active Directory" },
            { value: "ldap", label: "LDAP" },
          ]}
        />
        {text(
          "connectionUrl",
          "Server address",
          "ldaps://dc.example.com",
          "Use ldaps://, or turn on StartTLS, so that passwords are not sent in the clear."
        )}
        <label className="flex items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={form.startTls ?? false}
            onChange={(e) => update({ startTls: e.target.checked })}
          />
          Use StartTLS
        </label>
        {text("bindDn", "Bind DN", "CN=muxon,OU=Service,DC=example,DC=com")}
        <Input
          label="Bind password"
          type="password"
          fullWidth
          helperText={needsPassword ? undefined : "Leave empty to keep the current password."}
          value={form.bindPassword ?? ""}
          onChange={(e) => update({ bindPassword: e.target.value })}
        />
        {text("usersDn", "Users DN", "OU=Users,DC=example,DC=com")}
        {text(
          "groupsDn",
          "Groups DN",
          "OU=Groups,DC=example,DC=com",
          "Needed to give roles to groups."
        )}
        {text("usernameAttribute", "Username attribute", ad ? "sAMAccountName" : "uid")}
        {text("userFilter", "User filter (optional)", "(memberOf=CN=muxon,DC=example,DC=com)")}
        {result && (
          <p
            role="status"
            className={`text-sm ${result.success ? "text-success-600" : "text-error-600"}`}
          >
            {result.message}
          </p>
        )}
        <div className="flex justify-between gap-2 pt-2">
          <Button
            variant="secondary"
            onClick={() => run("test")}
            disabled={busy !== null || !isComplete}
          >
            {busy === "test" ? "Testing…" : "Test connection"}
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
              Cancel
            </Button>
            <Button onClick={() => run("save")} disabled={busy !== null || !isComplete}>
              {busy === "save" ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
