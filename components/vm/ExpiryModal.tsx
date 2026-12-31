"use client";

import { useState } from "react";
import { ApprovalNotice, useApprovalNote } from "@/components/approvals/ApprovalNotice";
import { HeldDialog } from "@/components/approvals/HeldDialog";
import { Button } from "@/components/ui/atoms/button";
import { Modal } from "@/components/ui/molecules/modal";
import { ExpiryField, useLeaseRules } from "@/components/vm/ExpiryField";
import type { HeldRequest } from "@/lib/approvals";
import { useCapabilities } from "@/lib/capabilities-context";
import { removeExpiry, renewalForecast, setExpiry, toDateTimeInput } from "@/lib/lease";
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
  const [held, setHeld] = useState<HeldRequest | null>(null);
  const { can } = useCapabilities();
  const isRequired =
    rules?.maxDays != null || rules?.maxRenewals != null || rules?.renewalsWithoutApproval != null;
  // Administrators who set the rules are not held by them.
  const forecast =
    value && !can("approval", "manageRules")
      ? renewalForecast(lease, new Date(value), rules)
      : null;
  const approval = useApprovalNote(forecast);

  const save = async (change: () => Promise<{ approval?: HeldRequest } | void>) => {
    setSaving(true);
    setError(null);
    try {
      const answer = await change();
      if (answer?.approval) {
        setHeld(answer.approval);
        return;
      }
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

  if (held) return <HeldDialog held={held} onClose={onClose} />;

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
        <ApprovalNotice
          forecast={forecast}
          note={approval.text}
          onNoteChange={approval.setText}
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
            onClick={() => void save(() => setExpiry(path, new Date(value), approval.note))}
          >
            {approval.isNeeded ? "Request approval" : "Save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
