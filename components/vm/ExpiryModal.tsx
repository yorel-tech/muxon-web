"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Modal } from "@/components/ui/molecules/modal";
import { ExpiryField, useLeaseRules } from "@/components/vm/ExpiryField";
import { removeExpiry, setExpiry, toDateTimeInput } from "@/lib/lease";
import type { Lease } from "@/types/vm";

/** Sets, moves or removes the expiry date of a VM or stack. */
export function ExpiryModal({
  tenantId,
  kind,
  name,
  path,
  lease,
  onClose,
  onSaved,
}: {
  tenantId: string;
  kind: "VM" | "STACK";
  name: string;
  /** API path of the VM or stack. */
  path: string;
  lease?: Lease | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const rules = useLeaseRules(tenantId);
  const [value, setValue] = useState(
    lease && !lease.expired ? toDateTimeInput(new Date(lease.expiresAt)) : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isRequired = rules?.maxDays != null || rules?.maxRenewals != null;

  const save = async (change: () => Promise<unknown>) => {
    setSaving(true);
    setError(null);
    try {
      await change();
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The expiry date was not saved");
      setSaving(false);
    }
  };

  const limits = [
    rules?.maxDays != null && `At most ${rules.maxDays} days from now.`,
    rules?.maxRenewals != null &&
      `Moved later ${lease?.renewals ?? 0} of ${rules.maxRenewals} times.`,
  ].filter(Boolean);

  return (
    <Modal isOpen onClose={onClose} title={`Expiry date of ${name}`} size="md">
      <div className="space-y-4">
        <p className="text-sm text-content">
          {kind === "STACK"
            ? "Muxon stops all VMs of the stack at this time and does not start them again until you set a later date. This date replaces any dates of the VMs."
            : "Muxon stops the VM at this time and does not start it again until you set a later date."}{" "}
          You get an email 7 days and 1 day before, if email is set up.
        </p>
        <ExpiryField
          label="Expires"
          value={value}
          onChange={setValue}
          rules={rules}
          hint={limits.join(" ") || undefined}
          disabled={saving}
        />
        {error && (
          <p role="alert" className="text-sm text-error-600">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {lease && !isRequired && (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => void save(() => removeExpiry(path))}
              className="mr-auto"
            >
              Remove date
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            disabled={saving || !value}
            onClick={() => void save(() => setExpiry(path, new Date(value)))}
          >
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
