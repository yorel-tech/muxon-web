"use client";

import { useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Modal } from "@/components/ui/molecules/modal";
import { ExpiryField, useLeaseRules } from "@/components/vm/ExpiryField";
import { removeVmExpiry, setVmExpiry, toDateTimeInput } from "@/lib/lease";
import type { Vm } from "@/types/vm";

/** Sets, moves or removes the expiry date of a VM. */
export function ExpiryModal({
  tenantId,
  vm,
  onClose,
  onSaved,
}: {
  tenantId: string;
  vm: Vm;
  onClose: () => void;
  onSaved: () => void;
}) {
  const rules = useLeaseRules(tenantId);
  const [value, setValue] = useState(
    vm.lease && !vm.lease.expired ? toDateTimeInput(new Date(vm.lease.expiresAt)) : ""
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
      `Moved later ${vm.lease?.renewals ?? 0} of ${rules.maxRenewals} times.`,
  ].filter(Boolean);

  return (
    <Modal isOpen onClose={onClose} title={`Expiry date of ${vm.name}`} size="md">
      <div className="space-y-4">
        <p className="text-sm text-content">
          Muxon stops the VM at this time and does not start it again until you set a later date.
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
          {vm.lease && !isRequired && (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => void save(() => removeVmExpiry(tenantId, vm.id))}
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
            onClick={() => void save(() => setVmExpiry(tenantId, vm.id, new Date(value)))}
          >
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
