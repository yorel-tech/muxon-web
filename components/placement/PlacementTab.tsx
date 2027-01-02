"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Loader2, Plus } from "lucide-react";
import {
  CpuTypeModal,
  DeviceTypeModal,
  HostGroupModal,
} from "@/components/placement/HardwareModals";
import { PolicyModal } from "@/components/placement/PolicyModal";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { LoadError } from "@/components/ui/molecules/load-error";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { useCapabilities } from "@/lib/capabilities-context";
import { describeError } from "@/lib/networking";
import {
  cpuTypes,
  describeConditions,
  describeEffect,
  describeMissing,
  deviceTypes,
  fetchHardware,
  fetchPolicyChoices,
  fetchViolations,
  hostGroups,
  PLACEMENT,
  placementPolicies,
  type CpuType,
  type DeviceType,
  type HostGroup,
  type Named,
  type PlacementPolicy,
  type PlacementViolation,
} from "@/lib/placement";
import { useProductInfo } from "@/lib/product-info-context";
import { useLoaded } from "@/lib/use-loaded";

type Dialog =
  | { kind: "policy"; item: PlacementPolicy | null }
  | { kind: "host"; item: HostGroup | null }
  | { kind: "cpu"; item: CpuType | null }
  | { kind: "device"; item: DeviceType | null }
  | { kind: "delete"; name: string; text: string; remove: () => Promise<void> };

const nameList = (items: Named[], none: string) =>
  items.length === 0 ? none : items.map(({ name }) => name).join(", ");

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-content">{title}</h2>
          <p className="text-sm text-console-muted">{description}</p>
        </div>
        {action}
      </div>
      <DataRegion>{children}</DataRegion>
    </section>
  );
}

const Name = ({ name, description }: { name: string; description?: string | null }) => (
  <>
    <span className="block font-medium text-content">{name}</span>
    {description && <span className="block text-sm text-console-muted">{description}</span>}
  </>
);

/**
 * Where the VMs of a datacenter may run, and the hardware that they can ask for. Core has only the
 * USB device types.
 */
export function PlacementTab({
  datacenterId,
  isProxmox,
}: {
  datacenterId: string;
  isProxmox: boolean;
}) {
  const { can } = useCapabilities();
  const hasAll = useProductInfo().hasCapability(PLACEMENT);
  const seesPolicies = hasAll && can("placement", "viewPolicies");
  const seesHardware = can("placement", "viewHardware");
  const editsPolicies = hasAll && can("placement", "managePolicies");
  const editsHardware = can("placement", "manageHardware");

  const load = useCallback(async () => {
    const [policies, groups, violations, hardware, cpus, devices, choices] = await Promise.all([
      seesPolicies ? placementPolicies.list(datacenterId) : [],
      seesPolicies ? hostGroups.list(datacenterId) : [],
      seesPolicies ? fetchViolations(datacenterId) : [],
      seesHardware ? fetchHardware(datacenterId) : { nodes: [], cpuModels: [], devices: [] },
      hasAll && seesHardware ? cpuTypes.list(datacenterId) : [],
      seesHardware ? deviceTypes.list(datacenterId) : [],
      editsPolicies ? fetchPolicyChoices() : { tenants: [], templates: [] },
    ]);
    return { policies, groups, violations, hardware, cpus, devices, choices };
  }, [datacenterId, hasAll, seesPolicies, seesHardware, editsPolicies]);
  const { data, error, reload } = useLoaded(load);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);

  if (!data) {
    return error ? (
      <LoadError what="the placement rules" message={describeError(error)} onRetry={reload} />
    ) : (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
      </div>
    );
  }

  const add = (label: string, next: Dialog, disabled = false) => (
    <Button
      size="sm"
      leftIcon={<Plus size={16} />}
      disabled={disabled}
      onClick={() => setDialog(next)}
    >
      {label}
    </Button>
  );
  /** The column with the buttons, or none for someone who may only look. */
  const actions = <T extends { id: string; name: string }>(
    isAllowed: boolean,
    edit: (item: T) => Dialog,
    remove: (datacenter: string, id: string) => Promise<void>,
    text: string
  ): Column<T>[] =>
    isAllowed
      ? [
          {
            key: "actions",
            header: "",
            cell: (item: T) => (
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => setDialog(edit(item))}
                >
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Delete ${item.name}`}
                  onClick={() =>
                    setDialog({
                      kind: "delete",
                      name: item.name,
                      text,
                      remove: () => remove(datacenterId, item.id),
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]
      : [];

  const policyColumns: Column<PlacementPolicy>[] = [
    { key: "name", header: "Policy", sortable: true, cell: (row) => <Name {...row} /> },
    { key: "for", header: "For", cell: describeConditions },
    { key: "rule", header: "Rule", cell: describeEffect },
    {
      key: "vms",
      header: "VMs",
      sortable: true,
      cell: ({ vms, broken }) => (
        <>
          {vms}
          {broken > 0 && <span className="block text-warning-700">{broken} elsewhere</span>}
        </>
      ),
    },
    ...actions<PlacementPolicy>(
      editsPolicies,
      (item) => ({ kind: "policy", item }),
      placementPolicies.remove,
      "New VMs no longer follow it. VMs stay where they are."
    ),
  ];
  const violationColumns: Column<PlacementViolation>[] = [
    {
      key: "vmName",
      header: "VM",
      sortable: true,
      cell: (row) => <span className="font-medium text-content">{row.vmName}</span>,
    },
    { key: "tenant", header: "Tenant", cell: (row) => row.tenant.name },
    { key: "node", header: "Node", cell: (row) => row.node.name },
    { key: "policy", header: "Policy", cell: (row) => row.policy.name },
  ];
  const groupColumns: Column<HostGroup>[] = [
    { key: "name", header: "Host group", sortable: true, cell: (row) => <Name {...row} /> },
    { key: "nodes", header: "Nodes", cell: (row) => nameList(row.nodes, "None") },
    { key: "policies", header: "Policies", cell: (row) => nameList(row.policies, "None") },
    ...actions<HostGroup>(
      editsPolicies,
      (item) => ({ kind: "host", item }),
      hostGroups.remove,
      "A host group that a policy uses cannot be deleted."
    ),
  ];
  const deviceColumns: Column<DeviceType>[] = [
    { key: "name", header: "Device type", sortable: true, cell: (row) => <Name {...row} /> },
    { key: "kind", header: "Kind", sortable: true, cell: (row) => row.kind },
    { key: "source", header: "Devices", cell: (row) => row.sources.join(", ") },
    {
      key: "nodes",
      header: "In use",
      cell: ({ nodes, missing }) => (
        <>
          {nodes.length === 0 && missing.length === 0 && (
            <span className="text-warning-700">No node has one</span>
          )}
          {nodes.map(({ id, name, total, used }) => (
            <span key={id} className="block">
              {name}: {used} of {total} used, {Math.max(0, total - used)} free
            </span>
          ))}
          {missing.map((device) => (
            <span
              key={`${device.node.id}/${device.source}/${device.vm?.id}`}
              className="block text-warning-700"
            >
              {describeMissing(device)}
            </span>
          ))}
        </>
      ),
    },
    { key: "vms", header: "VMs", sortable: true, cell: (row) => row.vms },
    ...actions<DeviceType>(
      editsHardware,
      (item) => ({ kind: "device", item }),
      deviceTypes.remove,
      "Tenants can no longer ask for it. A type that a VM or a policy uses cannot be deleted."
    ),
  ];
  const cpuColumns: Column<CpuType>[] = [
    {
      key: "name",
      header: "CPU type",
      sortable: true,
      cell: (row) => (
        <div className="flex items-start gap-2">
          <div>
            <Name {...row} />
          </div>
          {row.isDefault && <Badge variant="info">Default</Badge>}
        </div>
      ),
    },
    { key: "model", header: "Model", cell: (row) => row.model },
    {
      key: "nodes",
      header: "Nodes that fit",
      cell: ({ nodes }) =>
        nodes.length === 0 ? (
          <span className="text-warning-700">None</span>
        ) : (
          nameList(nodes, "None")
        ),
    },
    { key: "vms", header: "VMs", sortable: true, cell: (row) => row.vms },
    ...actions<CpuType>(
      editsHardware,
      (item) => ({ kind: "cpu", item }),
      cpuTypes.remove,
      "Tenants can no longer ask for it. A type that a VM has cannot be deleted."
    ),
  ];
  const modal = { datacenterId, hardware: data.hardware, onClose: close, onSaved: reload };

  return (
    <div className="space-y-10">
      {seesPolicies && (
        <>
          {data.violations.length > 0 && (
            <Section
              title="VMs that break a policy"
              description="They were there before the policy, or someone moved them. Muxon does not move them."
            >
              <Table
                itemLabel="VMs"
                columns={violationColumns}
                data={data.violations}
                getRowId={(row: PlacementViolation) => `${row.vmId}/${row.policy.id}`}
              />
            </Section>
          )}
          <Section
            title="Placement policies"
            description="Rules for where new VMs run, such as Windows VMs only on hosts with a license. Muxon spreads VMs evenly over the nodes that remain."
            action={
              editsPolicies &&
              add("New policy", { kind: "policy", item: null }, data.groups.length === 0)
            }
          >
            <Table
              itemLabel="placement policies"
              columns={policyColumns}
              data={data.policies}
              getRowId={(row: PlacementPolicy) => row.id}
              emptyMessage={
                data.groups.length === 0
                  ? "No policy yet. Add a host group first."
                  : "No policy yet. VMs can run on every node."
              }
            />
          </Section>
          <Section
            title="Host groups"
            description="Nodes that policies name together."
            action={editsPolicies && add("New host group", { kind: "host", item: null })}
          >
            <Table
              itemLabel="host groups"
              columns={groupColumns}
              data={data.groups}
              getRowId={(row: HostGroup) => row.id}
              emptyMessage="No host group yet."
            />
          </Section>
        </>
      )}
      {seesHardware && (
        <>
          <Section
            title="Device types"
            description={`${hasAll ? "GPUs, USB devices and other devices" : "USB devices"} of the servers that VMs can have for themselves. A tenant can use them once its access to this datacenter has a limit for them.`}
            action={editsHardware && add("New device type", { kind: "device", item: null })}
          >
            <Table
              itemLabel="device types"
              columns={deviceColumns}
              data={data.devices}
              getRowId={(row: DeviceType) => row.id}
              emptyMessage="No device type yet."
            />
          </Section>
        </>
      )}
      {hasAll && seesHardware && (
        <>
          <Section
            title="CPU types"
            description="CPUs that VMs can ask for. A VM only runs on nodes that fit its type."
            action={editsHardware && add("New CPU type", { kind: "cpu", item: null })}
          >
            <Table
              itemLabel="CPU types"
              columns={cpuColumns}
              data={data.cpus}
              getRowId={(row: CpuType) => row.id}
              emptyMessage="No CPU type yet. VMs get the usual CPU of the hypervisor."
            />
          </Section>
        </>
      )}

      {dialog?.kind === "policy" && (
        <PolicyModal
          datacenterId={datacenterId}
          policy={dialog.item}
          hostGroups={data.groups}
          deviceTypes={data.devices}
          choices={data.choices}
          onClose={close}
          onSaved={reload}
        />
      )}
      {dialog?.kind === "host" && <HostGroupModal {...modal} group={dialog.item} />}
      {dialog?.kind === "cpu" && <CpuTypeModal {...modal} type={dialog.item} />}
      {dialog?.kind === "device" && (
        <DeviceTypeModal
          {...modal}
          type={dialog.item}
          taken={data.devices
            .filter(({ id }) => id !== dialog.item?.id)
            .flatMap((type) => type.sources)}
          hasPci={hasAll}
          isProxmox={isProxmox}
        />
      )}
      {dialog?.kind === "delete" && (
        <ActionDialog
          title={`Delete ${dialog.name}?`}
          submitLabel="Delete"
          danger
          onSubmit={async () => {
            await dialog.remove();
            await reload();
          }}
          onClose={close}
        >
          <p className="text-sm text-content">{dialog.text}</p>
        </ActionDialog>
      )}
    </div>
  );
}
