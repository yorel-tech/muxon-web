"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Input } from "@/components/ui/atoms/input";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { APPROVER_OPTIONS, type Approver } from "@/lib/approvals";
import { applyLeaseRules, fetchLeaseRules, saveLeaseRules, type LeaseRules } from "@/lib/lease";

type NumberKey = Exclude<keyof LeaseRules, "renewalApprover">;

const FIELDS: { key: NumberKey; label: string; empty: string; help: string; min: number }[] = [
  {
    key: "defaultDays",
    label: "Default length in days",
    empty: "None",
    help: "New VMs and stacks get this when their creator picks no date.",
    min: 1,
  },
  {
    key: "maxDays",
    label: "Longest length in days",
    empty: "No limit",
    help: "With a limit, every new VM and stack must have an expiry date.",
    min: 1,
  },
  {
    key: "maxRenewals",
    label: "Number of renewals",
    empty: "No limit",
    help: "How often users may move a date later. Raise it to let them move a date again.",
    min: 0,
  },
  {
    key: "renewalsWithoutApproval",
    label: "Renewals without approval",
    empty: "All",
    help: "Later renewals wait until someone approves them. With 0, every renewal waits.",
    min: 0,
  },
  {
    key: "deleteAfterDays",
    label: "Delete expired VMs after days",
    empty: "Never",
    help: "Expired VMs are stopped and kept. Fill this in to delete them, disks included.",
    min: 1,
  },
];

type Form = Record<NumberKey, string> & { renewalApprover: Approver };

function toForm(rules: LeaseRules): Form {
  const text = (value?: number | null) => value?.toString() ?? "";
  return {
    defaultDays: text(rules.defaultDays),
    maxDays: text(rules.maxDays),
    maxRenewals: text(rules.maxRenewals),
    deleteAfterDays: text(rules.deleteAfterDays),
    renewalsWithoutApproval: text(rules.renewalsWithoutApproval),
    renewalApprover: rules.renewalApprover ?? "TENANT",
  };
}

function toRules(form: Form): LeaseRules {
  const number = (value: string) => (value.trim() === "" ? null : Number(value));
  const renewalsWithoutApproval = number(form.renewalsWithoutApproval);
  return {
    defaultDays: number(form.defaultDays),
    maxDays: number(form.maxDays),
    maxRenewals: number(form.maxRenewals),
    deleteAfterDays: number(form.deleteAfterDays),
    renewalsWithoutApproval,
    renewalApprover: renewalsWithoutApproval === null ? null : form.renewalApprover,
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** Rules for the expiry dates in a tenant. Enterprise only. */
export function LeaseRulesCard({ tenantId }: { tenantId: string }) {
  const [saved, setSaved] = useState<LeaseRules | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"delete" | "apply" | null>(null);

  const show = (rules: LeaseRules) => {
    setSaved(rules);
    setForm(toForm(rules));
  };

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      show(await fetchLeaseRules(tenantId));
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (action: () => Promise<string>) => {
    setConfirming(null);
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ text: await action(), isError: false });
    } catch (e) {
      setMessage({ text: errorText(e), isError: true });
    } finally {
      setBusy(false);
    }
  };

  const save = (rules: LeaseRules) =>
    run(async () => {
      show(await saveLeaseRules(tenantId, rules));
      return "Lease rules saved. Existing VMs and stacks keep their dates.";
    });

  const apply = () =>
    run(async () => {
      const { changed } = await applyLeaseRules(tenantId);
      return changed === 0
        ? "Every VM and stack already has an expiry date."
        : `${changed} ${changed === 1 ? "VM or stack" : "VMs and stacks"} got an expiry date.`;
    });

  if (loadError) return <LoadError what="the lease rules" message={loadError} onRetry={load} />;
  if (!form || !saved) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
      </div>
    );
  }

  const rules = toRules(form);
  const isChanged = JSON.stringify(form) !== JSON.stringify(toForm(saved));
  const deletesSooner =
    rules.deleteAfterDays != null &&
    (saved.deleteAfterDays == null || rules.deleteAfterDays < saved.deleteAfterDays);
  const savedDays = saved.defaultDays ?? saved.maxDays;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lease rules</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <Input
              key={field.key}
              label={field.label}
              aria-label={field.label}
              type="number"
              min={field.min}
              placeholder={field.empty}
              value={form[field.key]}
              onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
              helperText={field.help}
              disabled={busy}
              fullWidth
            />
          ))}
          {form.renewalsWithoutApproval.trim() !== "" && (
            <SelectField
              label="Who approves later renewals"
              value={form.renewalApprover}
              onChange={(renewalApprover) => setForm({ ...form, renewalApprover })}
              options={APPROVER_OPTIONS}
              disabled={busy}
            />
          )}
        </div>
        {message && (
          <p
            role={message.isError ? "alert" : "status"}
            className={`text-sm ${message.isError ? "text-error-600" : "text-content"}`}
          >
            {message.text}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || !isChanged}
            onClick={() => (deletesSooner ? setConfirming("delete") : void save(rules))}
          >
            Save
          </Button>
          <Button
            variant="secondary"
            disabled={busy || isChanged || savedDays == null}
            onClick={() => setConfirming("apply")}
          >
            Apply to existing VMs
          </Button>
        </div>
      </CardContent>

      {confirming === "delete" && (
        <Modal isOpen onClose={() => setConfirming(null)} title="Delete expired VMs?" size="md">
          <p className="text-sm text-content">
            Muxon will delete expired VMs of this tenant with their disks {rules.deleteAfterDays}{" "}
            days after they expire. This cannot be undone. VMs that have already expired are deleted{" "}
            {rules.deleteAfterDays} days from now at the earliest. Whoever set the date gets an
            email a day before.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void save(rules)}>
              Turn on deletion
            </Button>
          </div>
        </Modal>
      )}
      {confirming === "apply" && (
        <Modal isOpen onClose={() => setConfirming(null)} title="Apply to existing VMs?" size="md">
          <p className="text-sm text-content">
            Every VM and stack of this tenant without an expiry date gets one {savedDays} days from
            now. Muxon stops them at that time unless someone moves the date.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button onClick={() => void apply()}>Apply</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
