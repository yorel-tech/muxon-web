"use client";

import { useCallback, useState } from "react";
import { DetailRow } from "@/components/entity-detail/DetailRow";
import { GroupStateBadge } from "@/components/placement/GroupStateBadge";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { apiGet } from "@/lib/api";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import { describeGroupRule, fetchPlacementGroups, setVmGroup } from "@/lib/placement";
import type { QuotaGrant } from "@/lib/quotas";
import { useLoaded } from "@/lib/use-loaded";
import type { Vm } from "@/types/vm";

async function fetchChoices(tenantId: string, grantId: string | undefined) {
  const { items } = await apiGet<{ items?: QuotaGrant[] }>(
    `/api/v1/tenants/${tenantId}/datacenters?perPage=100`
  );
  const grant = items?.find(({ id }) => id === grantId);
  const datacenterId = grant?.datacenterId ?? grant?.datacenter?.id;
  if (!datacenterId) throw new Error("The tenant has no access to the datacenter of this VM.");
  return { datacenterId, groups: await fetchPlacementGroups(tenantId, datacenterId) };
}

function ChangeGroupDialog({
  vm,
  tenantId,
  onDone,
  onClose,
}: {
  vm: Vm;
  tenantId: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const grantId = vm.tenant_datacenter_grant_id;
  const load = useCallback(() => fetchChoices(tenantId, grantId), [tenantId, grantId]);
  const { data, error } = useLoaded(load);
  const current = vm.placement_group?.id ?? "";
  const [groupId, setGroupId] = useState(current);

  return (
    <ActionDialog
      title={`Placement group of ${vm.name}`}
      submitLabel="Save"
      submitDisabled={!data || groupId === current}
      onSubmit={async () => {
        await setVmGroup(tenantId, data!.datacenterId, vm, groupId || null);
        onDone();
      }}
      onClose={onClose}
    >
      <SelectField
        label="Group"
        value={groupId}
        onChange={setGroupId}
        options={[
          { value: "", label: "None" },
          ...(data?.groups ?? []).map(({ id, name, rule, strength }) => ({
            value: id,
            label: `${name} (${describeGroupRule(rule, strength).toLowerCase()})`,
          })),
        ]}
      />
      {error != null && (
        <p role="alert" className="text-sm text-error-600">
          {describeError(error)}
        </p>
      )}
      <p className="text-sm text-console-muted">
        The VM stays on its server. The page of the group says whether the rule is met then.
      </p>
    </ActionDialog>
  );
}

/** The placement group of a VM. Enterprise only. */
export function PlacementCard({
  vm,
  tenantId,
  onChanged,
}: {
  vm: Vm;
  tenantId: string;
  onChanged: () => void;
}) {
  const { can } = useCapabilities();
  const [changing, setChanging] = useState(false);
  const group = vm.placement_group;

  return (
    <Card className="mt-6">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Placement</CardTitle>
          {/* Changing a VM needs the same permission as changing its size. */}
          {can("vm", "resize") && (
            <Button variant="secondary" size="sm" onClick={() => setChanging(true)}>
              Change group
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="py-2">
        <DetailRow label="Group" value={group?.name ?? "None"} />
        {group?.state && (
          <DetailRow label="State" value={<GroupStateBadge state={group.state} />} />
        )}
      </CardContent>
      {changing && (
        <ChangeGroupDialog
          vm={vm}
          tenantId={tenantId}
          onDone={onChanged}
          onClose={() => setChanging(false)}
        />
      )}
    </Card>
  );
}
