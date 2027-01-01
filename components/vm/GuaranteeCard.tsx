"use client";

import { useCallback, useState } from "react";
import { DetailRow } from "@/components/entity-detail/DetailRow";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { GuaranteeFields, type GuaranteeText } from "@/components/vm/GuaranteeFields";
import { apiGet } from "@/lib/api";
import { useCapabilities } from "@/lib/capabilities-context";
import {
  describeVmGuarantee,
  ownGuaranteeProblem,
  saveVmGuarantee,
  typedNumber,
  type VmGuarantee,
} from "@/lib/capacity";
import type { QuotaGrant } from "@/lib/quotas";
import { useLoaded } from "@/lib/use-loaded";
import type { Vm } from "@/types/vm";

function ChangeGuaranteeDialog({
  vm,
  guarantee,
  tenantId,
  onDone,
  onClose,
}: {
  vm: Vm;
  guarantee: VmGuarantee;
  tenantId: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const grantId = vm.tenant_datacenter_grant_id;
  const load = useCallback(async () => {
    const { items } = await apiGet<{ items?: QuotaGrant[] }>(
      `/api/v1/tenants/${tenantId}/datacenters?perPage=100`
    );
    return items?.find(({ id }) => id === grantId)?.guarantee ?? null;
  }, [tenantId, grantId]);
  const { data: share } = useLoaded(load);
  const size = {
    cpus: vm.spec?.compute?.cpus ?? 0,
    memoryMb: vm.spec?.compute?.memorySizeMb ?? 0,
  };
  const [text, setText] = useState<GuaranteeText>({
    cpus: guarantee.ownCpus ? String(guarantee.cpus) : "",
    memoryMb: guarantee.ownMemory ? String(guarantee.memoryMb) : "",
  });

  return (
    <ActionDialog
      title={`Guarantee of ${vm.name}`}
      submitLabel="Save"
      onSubmit={async () => {
        const own = { cpus: typedNumber(text.cpus), memoryMb: typedNumber(text.memoryMb) };
        const problem = ownGuaranteeProblem(own, size);
        if (problem) return problem;
        await saveVmGuarantee(tenantId, vm.id, own);
        onDone();
      }}
      onClose={onClose}
    >
      <GuaranteeFields
        share={share ?? { cpuPercent: 0, memoryPercent: 0 }}
        size={size}
        value={text}
        onChange={setText}
      />
      <p className="text-sm text-console-muted">
        The VM keeps running. The change works within a minute.
      </p>
    </ActionDialog>
  );
}

/** What a VM always gets, also when its server is busy. */
export function GuaranteeCard({
  vm,
  guarantee,
  tenantId,
  onChanged,
}: {
  vm: Vm;
  guarantee: VmGuarantee;
  tenantId: string;
  onChanged: () => void;
}) {
  const { can } = useCapabilities();
  const [changing, setChanging] = useState(false);

  return (
    <section aria-label="Guaranteed">
      <Card className="mt-6">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Guaranteed</CardTitle>
            {/* Changing a VM needs the same permission as changing its size. */}
            {can("vm", "resize") && (
              <Button variant="secondary" size="sm" onClick={() => setChanging(true)}>
                Change guarantee
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="py-2">
          <DetailRow
            label="CPU"
            value={describeVmGuarantee("cpu", guarantee.cpus, guarantee.ownCpus)}
          />
          <DetailRow
            label="Memory"
            value={describeVmGuarantee("memory", guarantee.memoryMb, guarantee.ownMemory)}
          />
        </CardContent>
      </Card>
      {changing && (
        <ChangeGuaranteeDialog
          vm={vm}
          guarantee={guarantee}
          tenantId={tenantId}
          onDone={onChanged}
          onClose={() => setChanging(false)}
        />
      )}
    </section>
  );
}
