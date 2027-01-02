"use client";

import { useCallback } from "react";
import { Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { fetchVpcs, vpcApi } from "@/lib/api/networking";
import { useLoaded, type Loaded } from "@/lib/use-loaded";
import { ipAllocations, type NicForm, type SubnetChoice } from "@/lib/vm-nics";

/** The subnets that a VM in the datacenter can be put in, from every VPC of the tenant. */
export function useSubnetChoices(
  tenantId: string | null,
  datacenterId: string | undefined
): Loaded<SubnetChoice[]> {
  const load = useCallback(async () => {
    const vpcs = await fetchVpcs(tenantId!);
    const perVpc = await Promise.all(
      vpcs.map(async (vpc) => {
        const api = vpcApi(tenantId!, vpc.id);
        const [subnets, securityGroups] = await Promise.all([api.subnets(), api.securityGroups()]);
        return subnets
          .filter((subnet) => subnet.datacenterId === datacenterId && subnet.status === "ACTIVE")
          .map((subnet) => ({ ...subnet, vpcName: vpc.name, securityGroups }));
      })
    );
    return perVpc.flat();
  }, [tenantId, datacenterId]);
  return useLoaded(tenantId && datacenterId ? load : null);
}

const OTHER_NETWORK = "other";

/** The fields of one network card: its network, firewall and address. */
export function NicFields({
  nic,
  subnets,
  onChange,
  onRemove,
  disabled,
}: {
  nic: NicForm;
  subnets: SubnetChoice[];
  onChange: (nic: NicForm) => void;
  /** Left out for a card that has to stay. */
  onRemove?: () => void;
  disabled?: boolean;
}) {
  const subnet = subnets.find((candidate) => candidate.id === nic.subnetId);
  const groups = nic.securityGroupIds ?? [];

  const selectNetwork = (id: string) =>
    onChange(
      id === OTHER_NETWORK
        ? { isPrimary: nic.isPrimary, ip_allocation: "dhcp" }
        : { isPrimary: nic.isPrimary, subnetId: id, ip_allocation: "pool" }
    );

  return (
    <div className="space-y-3 rounded-lg border border-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <Checkbox
          size="sm"
          label="Primary"
          checked={nic.isPrimary}
          onChange={(event) => onChange({ ...nic, isPrimary: event.target.checked })}
          disabled={disabled}
        />
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            disabled={disabled}
            className="rounded p-1 text-console-muted hover:text-error-600"
            aria-label="Remove NIC"
          >
            <Trash2 size={16} aria-hidden />
          </button>
        )}
      </div>
      <SelectField
        label="Network"
        value={nic.subnetId ?? OTHER_NETWORK}
        onChange={selectNetwork}
        disabled={disabled}
        options={[
          ...subnets.map(({ id, vpcName, name, cidr }) => ({
            value: id,
            label: `${vpcName} / ${name} (${cidr})`,
          })),
          { value: OTHER_NETWORK, label: "A network of the hypervisor" },
        ]}
      />
      {subnet ? (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-content">Security groups</legend>
          {subnet.securityGroups.length === 0 && (
            <p className="text-sm text-console-muted">
              {subnet.vpcName} has no security groups yet.
            </p>
          )}
          <div className="space-y-1.5">
            {subnet.securityGroups.map(({ id, name }) => (
              <Checkbox
                key={id}
                size="sm"
                label={name}
                checked={groups.includes(id)}
                disabled={disabled}
                onChange={(event) =>
                  onChange({
                    ...nic,
                    securityGroupIds: event.target.checked
                      ? [...groups, id]
                      : groups.filter((group) => group !== id),
                  })
                }
              />
            ))}
          </div>
        </fieldset>
      ) : (
        <TextField
          label="Network name or ID"
          placeholder="default"
          value={nic.network ?? ""}
          onChange={(network) => onChange({ ...nic, network: network || undefined })}
          disabled={disabled}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="IP allocation"
          value={nic.ip_allocation}
          onChange={(ip_allocation) => onChange({ ...nic, ip_allocation })}
          disabled={disabled}
          options={ipAllocations(subnet !== undefined)}
          helperText={
            subnet && nic.ip_allocation === "pool"
              ? `Muxon picks a free address in ${subnet.cidr} and sets it up in the VM.`
              : undefined
          }
        />
        {nic.ip_allocation === "static" && (
          <TextField
            label="IP address"
            placeholder="192.168.1.10"
            value={nic.ip_address ?? ""}
            onChange={(address) => onChange({ ...nic, ip_address: address || null })}
            helperText={subnet ? `Inside ${subnet.cidr}, not in use yet` : undefined}
            disabled={disabled}
          />
        )}
        {nic.ip_allocation === "static" && !subnet && (
          <>
            <TextField
              label="Prefix length"
              type="number"
              min={1}
              placeholder="24"
              value={nic.prefix ?? ""}
              onChange={(prefix) => onChange({ ...nic, prefix })}
              disabled={disabled}
            />
            <TextField
              label="Gateway (optional)"
              placeholder="192.168.1.1"
              value={nic.gateway ?? ""}
              onChange={(gateway) => onChange({ ...nic, gateway })}
              disabled={disabled}
            />
          </>
        )}
      </div>
    </div>
  );
}
