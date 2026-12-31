"use client";

import { useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { Input } from "@/components/ui/atoms/input";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import {
  describeRetention,
  describeSchedule,
  fetchBackupPolicies,
  fetchBackupRules,
  saveBackupRules,
  type BackupPolicy,
  type BackupRules,
} from "@/lib/backups";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";

function RulesForm({
  tenantId,
  policies,
  initial,
}: {
  tenantId: string;
  policies: BackupPolicy[];
  initial: BackupRules;
}) {
  const [rules, setRules] = useState(initial);
  const [applyToExisting, setApplyToExisting] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const { policyIds, defaultPolicyId, allowNoPolicy } = rules;

  const allow = (id: string, isAllowed: boolean) =>
    setRules({
      ...rules,
      policyIds: isAllowed ? [...policyIds, id] : policyIds.filter((other) => other !== id),
      defaultPolicyId: !isAllowed && defaultPolicyId === id ? null : defaultPolicyId,
    });

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      setRules(
        await saveBackupRules(tenantId, {
          ...rules,
          // Without a default, new VMs start without a policy.
          allowNoPolicy: allowNoPolicy || !defaultPolicyId,
          applyToExisting: applyToExisting && Boolean(defaultPolicyId),
        })
      );
      setMessage({
        text: applyToExisting
          ? "Backup rules saved. VMs without a policy have the default now."
          : "Backup rules saved. VMs keep the policy that they have.",
        isError: false,
      });
      setApplyToExisting(false);
    } catch (e) {
      setMessage({ text: describeError(e), isError: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <CardContent className="space-y-6">
      <fieldset className="space-y-3" disabled={busy}>
        <legend className="mb-2 text-sm font-medium text-content-secondary">
          Policies that this tenant can use
        </legend>
        {policies.length === 0 && (
          <p className="text-sm text-console-muted">
            There is no backup policy yet. Add one on the Backups page.
          </p>
        )}
        {policies.map(({ id, name, schedule, retention }) => (
          <div key={id}>
            <Checkbox
              label={name}
              checked={policyIds.includes(id)}
              onChange={(event) => allow(id, event.target.checked)}
            />
            <p className="ml-8 text-sm text-console-muted">
              {describeSchedule(schedule)}. {describeRetention(retention)}.
            </p>
          </div>
        ))}
      </fieldset>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <SelectField
          label="Policy of new VMs"
          value={defaultPolicyId ?? ""}
          onChange={(id) => setRules({ ...rules, defaultPolicyId: id || null })}
          options={[
            { value: "", label: "None" },
            ...policies
              .filter(({ id }) => policyIds.includes(id))
              .map(({ id, name }) => ({ value: id, label: name })),
          ]}
          helperText="New VMs get it when their creator picks no other."
          disabled={busy}
        />
        <Input
          label="Manual backups per VM"
          aria-label="Manual backups per VM"
          type="number"
          min={0}
          max={50}
          value={rules.maxManualBackups ?? ""}
          placeholder="5"
          onChange={(event) =>
            setRules({
              ...rules,
              maxManualBackups: event.target.value === "" ? null : Number(event.target.value),
            })
          }
          helperText="With 0, users cannot back up a VM themselves."
          disabled={busy}
          fullWidth
        />
      </div>
      <Checkbox
        label="VMs may have no backups"
        checked={allowNoPolicy || !defaultPolicyId}
        onChange={(event) => setRules({ ...rules, allowNoPolicy: event.target.checked })}
        disabled={busy || !defaultPolicyId}
      />
      {defaultPolicyId && (
        <Checkbox
          label="Also give the policy of new VMs to existing VMs without a policy"
          checked={applyToExisting}
          onChange={(event) => setApplyToExisting(event.target.checked)}
          disabled={busy}
        />
      )}
      {message && (
        <p
          role={message.isError ? "alert" : "status"}
          className={`text-sm ${message.isError ? "text-error-600" : "text-content"}`}
        >
          {message.text}
        </p>
      )}
      <Button isLoading={busy} onClick={() => void save()}>
        Save
      </Button>
    </CardContent>
  );
}

/** Which backup policies a tenant can use. Enterprise only. */
export function BackupRulesCard({ tenantId }: { tenantId: string }) {
  const load = useCallback(
    () => Promise.all([fetchBackupPolicies(), fetchBackupRules(tenantId)]),
    [tenantId]
  );
  const { data, error, reload } = useLoaded(load);
  if (!data && error) {
    return <LoadError what="the backup rules" message={describeError(error)} onRetry={reload} />;
  }
  if (!data) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
      </div>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Backup rules</CardTitle>
      </CardHeader>
      <RulesForm tenantId={tenantId} policies={data[0]} initial={data[1]} />
    </Card>
  );
}
