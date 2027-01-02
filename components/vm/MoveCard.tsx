"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/atoms/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import { describeRule, fetchNoncompliantVms } from "@/lib/noncompliant-vms";
import { useLoaded } from "@/lib/use-loaded";
import {
  DO_NOT_MOVE_DEVICES,
  DO_NOT_MOVE_HELP,
  fetchDatacenterIdOfVm,
  isMoving,
  setMoveWhileRunning,
} from "@/lib/vm-moves";
import type { Vm } from "@/types/vm";

/** Whether a VM may move while it runs, and what its moves are doing. It never names a server. */
export function MoveCard({
  vm,
  tenantId,
  onChanged,
}: {
  vm: Vm;
  tenantId: string;
  onChanged: () => void | Promise<void>;
}) {
  const { can } = useCapabilities();
  /** What is being saved, shown before Core has answered. */
  const [saving, setSaving] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const movesVms = can("placement", "moveVms");
  const grantId = vm.tenant_datacenter_grant_id;
  const loadBroken = useCallback(async () => {
    const datacenterId = await fetchDatacenterIdOfVm(tenantId, {
      tenant_datacenter_grant_id: grantId,
    });
    const { items } = await fetchNoncompliantVms(datacenterId);
    return { datacenterId, broken: items.find(({ vmId }) => vmId === vm.id) };
  }, [tenantId, grantId, vm.id]);
  const placement = useLoaded(movesVms ? loadBroken : null).data;
  const hasDevices = Boolean(vm.spec?.devices?.length);

  const save = async (doNotMove: boolean) => {
    setSaving(doNotMove);
    setError(null);
    try {
      await setMoveWhileRunning(tenantId, vm.id, !doNotMove);
      await onChanged();
    } catch (cause) {
      setError(describeError(cause));
    }
    setSaving(null);
  };

  if (vm.status === "DELETED" || vm.moveWhileRunning == null) return null;
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Moves between servers</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 py-2 text-sm">
        {placement?.broken && (
          <div>
            <Badge variant={placement.broken.state === "NOT_COMPLIANT" ? "error" : "warning"}>
              {placement.broken.state === "NOT_COMPLIANT" ? "Not compliant" : "Preference not met"}
            </Badge>
            <p className="mt-1 text-content">
              {placement.broken.rules.map(describeRule).join(". ")}.{" "}
              <Link
                href={`/system/datacenters/${placement.datacenterId}`}
                className="text-accent-ink hover:underline"
              >
                Fix it in the datacenter, under Placement
              </Link>
            </p>
          </div>
        )}
        {isMoving(vm) && (
          <p className="text-content">
            The VM is being moved to another server. You can go on using it.
          </p>
        )}
        {vm.moveWaiting && (
          <p className="text-content">
            The VM moves to another server when it is next stopped. Starting it can take longer
            then. A restart does not move it.
          </p>
        )}
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1"
            checked={saving ?? !vm.moveWhileRunning}
            // Changing it needs the same permission as changing the size.
            disabled={saving !== null || hasDevices || !can("vm", "resize")}
            onChange={(event) => void save(event.target.checked)}
          />
          <span>
            <span className="font-medium text-content">Do not move while running</span>
            <span className="block text-console-muted">
              {hasDevices ? DO_NOT_MOVE_DEVICES : DO_NOT_MOVE_HELP}
            </span>
          </span>
        </label>
        {error && (
          <p role="alert" className="text-error-600">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
