"use client";

import { useCallback, useState } from "react";
import { AlertTriangle, Loader2, Pencil } from "lucide-react";
import { OvercommitSwitch } from "@/components/datacenter/OvercommitSwitch";
import { DetailRow } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { TextField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { apiPut } from "@/lib/api";
import {
  fetchCapacityPolicy,
  fetchCapacitySummary,
  formatAmount,
  formatNumber,
  GUARANTEES,
  policyProblem,
  saveCapacityPolicy,
  typedNumber,
  type CapacityAmounts,
  type CapacityPolicy,
  type CapacitySummary,
  type Resource,
} from "@/lib/capacity";
import { describeError } from "@/lib/networking";
import { useProductInfo } from "@/lib/product-info-context";
import { useLoaded } from "@/lib/use-loaded";
import type { DatacenterDetail } from "@/types/datacenter";

const TITLE: Record<Resource, string> = { memory: "Memory", cpu: "CPU" };

function AmountsCard({
  resource,
  amounts,
  hasGuarantees,
}: {
  resource: Resource;
  amounts: CapacityAmounts;
  hasGuarantees: boolean;
}) {
  const show = (value: number | null | undefined) =>
    value == null ? "—" : formatAmount(resource, value);
  const { tenantsWithoutLimit: unlimited } = amounts;
  return (
    <section aria-label={TITLE[resource]}>
      <Card bordered>
        <CardHeader>
          <span className="font-semibold text-gray-900">{TITLE[resource]}</span>
        </CardHeader>
        <CardContent className="pt-2">
          <DetailRow label="In the servers" value={show(amounts.installed)} />
          <DetailRow label="Usable for VMs" value={show(amounts.usable)} />
          <DetailRow label="Given to VMs" value={show(amounts.given)} />
          <DetailRow
            label="Limits of tenants"
            value={
              unlimited > 0
                ? `${show(amounts.limits)}, and ${unlimited} without a limit`
                : show(amounts.limits)
            }
          />
          {hasGuarantees && (
            <>
              <DetailRow label="Guaranteed to tenants" value={show(amounts.guaranteed)} />
              <DetailRow label="Used of it by VMs" value={show(amounts.guaranteedToVms)} />
              <DetailRow label="Can still be guaranteed" value={show(amounts.guaranteeable)} />
            </>
          )}
          {amounts.limitsExceedHardware && (
            <p className="mt-3 flex items-start gap-2 text-sm text-warning-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              The limits of tenants add up to more than the servers have. Not all tenants can use
              their limit at the same time.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

const typed = (value: number | null | undefined) => (value == null ? "" : String(value));

function CapacityDialog({
  datacenter,
  policy,
  summary,
  onDone,
  onClose,
}: {
  datacenter: DatacenterDetail;
  /** Null in Core. */
  policy: CapacityPolicy | null;
  summary: CapacitySummary;
  onDone: () => void;
  onClose: () => void;
}) {
  const { settings = {} } = datacenter;
  const [allowed, setAllowed] = useState(settings.memoryOvercommitAllowed ?? true);
  const [hostMemory, setHostMemory] = useState(typed(settings.hostMemoryMb));
  // 1 is the same as no overcommit, which the switch says.
  const [memoryRatio, setMemoryRatio] = useState(
    policy?.memoryRatio === 1 ? "" : typed(policy?.memoryRatio)
  );
  const [cpuRatio, setCpuRatio] = useState(typed(policy?.cpuRatio));
  const [spareServers, setSpareServers] = useState(typed(policy?.spareServers ?? 0));

  const save = async () => {
    const hostMemoryMb = typedNumber(hostMemory) ?? 0;
    if (!Number.isInteger(hostMemoryMb) || hostMemoryMb < 0) return "Enter the memory in MB.";
    if (policy) {
      const next: CapacityPolicy = {
        memoryRatio: allowed ? typedNumber(memoryRatio) : 1,
        cpuRatio: typedNumber(cpuRatio),
        spareServers: typedNumber(spareServers) ?? 0,
      };
      const problem = policyProblem(next, summary.serverCount);
      if (problem) return problem;
      await saveCapacityPolicy(datacenter.id, next);
    }
    if (!policy || hostMemoryMb !== (settings.hostMemoryMb ?? 0)) {
      await apiPut(`/api/v1/datacenters/${datacenter.id}/settings`, {
        ...settings,
        // With a policy, the ratio in it says this already.
        memoryOvercommitAllowed: policy ? undefined : allowed,
        hostMemoryMb,
      });
    }
    onDone();
  };

  return (
    <ActionDialog
      title={`Capacity of ${datacenter.name}`}
      submitLabel="Save"
      onSubmit={save}
      onClose={onClose}
    >
      <OvercommitSwitch checked={allowed} onChange={setAllowed} />
      {policy && allowed && (
        <div>
          <TextField
            label="Memory ratio"
            value={memoryRatio}
            onChange={setMemoryRatio}
            placeholder="No limit"
            helperText="Memory given to VMs for each GB there is, at most 2."
          />
          <p role="note" className="mt-2 text-sm text-warning-700">
            Guarantees of memory then hold only if the guest systems of all VMs give memory back
            when asked. Without overcommit they always hold.
          </p>
        </div>
      )}
      {policy && (
        <>
          <TextField
            label="CPU ratio"
            value={cpuRatio}
            onChange={setCpuRatio}
            placeholder="No limit"
            helperText="Virtual CPUs for each CPU thread, at most 16. 4 is a usual value."
          />
          <TextField
            label="Spare servers"
            value={spareServers}
            onChange={setSpareServers}
            helperText="Servers whose capacity stays free, so that the others can take over when one fails."
          />
        </>
      )}
      <TextField
        label="Memory that each server keeps (MB)"
        value={hostMemory}
        onChange={setHostMemory}
        placeholder="Default"
        helperText="For the hypervisor itself. The default is 5% of the memory, and at least 2 GB."
      />
    </ActionDialog>
  );
}

/** How much of a datacenter is given out, and how much may be. */
export function CapacityTab({
  datacenter,
  canEdit,
  onChanged,
}: {
  datacenter: DatacenterDetail;
  canEdit: boolean;
  onChanged: () => Promise<void>;
}) {
  const { id, settings } = datacenter;
  const { hasCapability } = useProductInfo();
  const hasGuarantees = hasCapability(GUARANTEES);
  const load = useCallback(async () => {
    const [summary, policy] = await Promise.all([
      fetchCapacitySummary(id),
      hasGuarantees ? fetchCapacityPolicy(id) : null,
    ]);
    return { summary, policy };
  }, [id, hasGuarantees]);
  const { data, error, reload } = useLoaded(load);
  const [editing, setEditing] = useState(false);

  if (!data) {
    return error ? (
      <LoadError what="the capacity" message={describeError(error)} onRetry={reload} />
    ) : (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
      </div>
    );
  }
  const { summary, policy } = data;
  const allowed = policy ? policy.memoryRatio !== 1 : (settings?.memoryOvercommitAllowed ?? true);
  const ratio = (value: number | null | undefined) =>
    value == null ? "No limit" : formatNumber(value);

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {(["memory", "cpu"] as const).map((resource) => (
          <AmountsCard
            key={resource}
            resource={resource}
            amounts={summary[resource]}
            hasGuarantees={hasGuarantees}
          />
        ))}
      </div>
      <Card bordered>
        <CardHeader className="flex flex-row items-center justify-between">
          <span className="font-semibold text-gray-900">Rules</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={!canEdit}
            onClick={() => setEditing(true)}
          >
            <Pencil className="h-4 w-4 mr-1" />
            Edit capacity
          </Button>
        </CardHeader>
        <CardContent className="pt-2">
          <DetailRow label="Memory overcommit" value={allowed ? "Allowed" : "Not allowed"} />
          {policy && (
            <>
              {allowed && <DetailRow label="Memory ratio" value={ratio(policy.memoryRatio)} />}
              <DetailRow label="CPU ratio" value={ratio(policy.cpuRatio)} />
              <DetailRow
                label="Spare servers"
                value={`${policy.spareServers} of ${summary.serverCount}`}
              />
            </>
          )}
          <DetailRow
            label="Kept by each server"
            value={
              settings?.hostMemoryMb
                ? formatAmount("memory", settings.hostMemoryMb)
                : "Default (5% of its memory, at least 2 GB)"
            }
          />
        </CardContent>
      </Card>
      {editing && (
        <CapacityDialog
          datacenter={datacenter}
          policy={policy}
          summary={summary}
          onDone={() => {
            void onChanged();
            void reload();
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
