"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Modal } from "@/components/ui/molecules/modal";
import { createAccount, setAccountPassword, type Account } from "@/lib/identity";

/** The shortest password the API accepts. The identity provider may ask for more. */
const MIN_PASSWORD = 8;

export interface AccountModalProps {
  /** Set to give this account a new password; left out to create an account. */
  account?: Account;
  onClose: () => void;
  onSaved: () => void;
}

/** Creates a local account, or sets a new password for one. Mount it to open it. */
export function NewAccountModal({ account, onClose, onSaved }: AccountModalProps) {
  const [form, setForm] = useState({
    username: "",
    email: "",
    firstName: "",
    lastName: "",
    password: "",
  });
  const [temporary, setTemporary] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isComplete =
    form.password.length >= MIN_PASSWORD &&
    (account ||
      (form.username.trim() && form.email.trim() && form.firstName.trim() && form.lastName.trim()));

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      if (account) {
        await setAccountPassword(account.id, form.password, temporary);
      } else {
        await createAccount({
          username: form.username.trim(),
          email: form.email.trim(),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          password: form.password,
          temporary,
        });
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setIsSaving(false);
    }
  };

  const field = (key: keyof typeof form, label: string, type: "text" | "email" = "text") => (
    <Input
      id={`account-${key}`}
      label={label}
      type={type}
      fullWidth
      value={form[key]}
      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
    />
  );

  return (
    <Modal
      isOpen
      onClose={isSaving ? () => {} : onClose}
      title={account ? `New password for ${account.username}` : "Create account"}
    >
      <div className="space-y-4">
        {!account && (
          <>
            {field("username", "Username")}
            {field("email", "Email", "email")}
            <div className="grid grid-cols-2 gap-3">
              {field("firstName", "First name")}
              {field("lastName", "Last name")}
            </div>
          </>
        )}
        <Input
          id="account-password"
          label="Password"
          type="password"
          showPasswordToggle
          fullWidth
          helperText={`At least ${MIN_PASSWORD} characters.`}
          value={form.password}
          onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
        />
        <label className="flex items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={temporary}
            onChange={(e) => setTemporary(e.target.checked)}
          />
          They must change it at next sign-in
        </label>
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving || !isComplete}>
            {isSaving ? "Saving…" : account ? "Set password" : "Create account"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
