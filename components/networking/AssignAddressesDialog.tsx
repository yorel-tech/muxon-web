"use client";

import { useState } from "react";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { datacenterNetworkApi } from "@/lib/api/networking";
import { describeRange, poolLimits, toAssignmentInput } from "@/lib/public-addresses";
import type { PublicIpPool } from "@/types/networking";

/** A pool with the name of its datacenter, when there is more than one. */
export interface PoolChoice extends PublicIpPool {
  datacenterName?: string;
}

/** Gives addresses of a pool to a tenant. What there is only one of is not asked for. */
export function AssignAddressesDialog({
  pools,
  tenants,
  onClose,
  onDone,
}: {
  pools: PoolChoice[];
  tenants: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [poolId, setPoolId] = useState(pools.length === 1 ? pools[0].id : "");
  const [tenantId, setTenantId] = useState(tenants.length === 1 ? tenants[0].id : "");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const pool = pools.find(({ id }) => id === poolId);
  const limits = pool && poolLimits(pool);

  return (
    <ActionDialog
      title="Assign public addresses"
      submitLabel="Assign"
      onClose={onClose}
      onSubmit={async () => {
        if (!pool) return "Select a pool.";
        if (!tenantId) return "Select a tenant.";
        const input = toAssignmentInput(pool, first, last);
        if (typeof input === "string") return input;
        await datacenterNetworkApi(pool.datacenterId).assignAddresses(pool.id, {
          tenantId,
          ...input,
        });
        await onDone();
      }}
    >
      <SelectField
        label="Tenant"
        value={tenantId}
        onChange={setTenantId}
        placeholder="Select a tenant"
        options={tenants.map(({ id, name }) => ({ value: id, label: name }))}
      />
      <SelectField
        label="Public IP pool"
        value={poolId}
        onChange={setPoolId}
        placeholder={pools.length === 0 ? "No pool yet" : "Select a pool"}
        options={pools.map(({ id, name, cidr, datacenterName }) => ({
          value: id,
          label: `${name} (${cidr})${datacenterName ? ` in ${datacenterName}` : ""}`,
        }))}
        helperText={limits ? `It has ${describeRange(limits.first, limits.last)}.` : undefined}
      />
      <TextField
        label="First address"
        value={first}
        onChange={setFirst}
        placeholder={limits?.first}
      />
      <TextField
        label="Last address (optional)"
        value={last}
        onChange={setLast}
        helperText="Leave it empty for a single address. Only this tenant can use the addresses."
      />
    </ActionDialog>
  );
}
