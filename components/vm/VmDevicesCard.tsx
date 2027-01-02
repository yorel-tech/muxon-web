"use client";

import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { ApprovalNotice, useApprovalNote } from "@/components/approvals/ApprovalNotice";
import { PluginNotes } from "@/components/approvals/PluginNotes";
import { HeldDialog } from "@/components/approvals/HeldDialog";
import { useEstimate } from "@/components/showback/useEstimate";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { Modal } from "@/components/ui/molecules/modal";
import {
  addVmDevice,
  addVmDisk,
  addVmNic,
  fetchVmStorageClasses,
  removeVmDevice,
  removeVmDisk,
  removeVmNic,
  type VmOperationResponse,
} from "@/lib/api/vm";
import { useSubnetChoices } from "@/components/vm/NicFields";
import { fetchTenantDatacenters } from "@/lib/api/networking";
import type { HeldRequest } from "@/lib/approvals";
import { useCapabilities } from "@/lib/capabilities-context";
import {
  DEVICE_TYPES,
  fetchTenantHardware,
  needsStop,
  usableDevices,
  type TenantHardware,
} from "@/lib/placement";
import { useProductInfo } from "@/lib/product-info-context";
import { vmEstimate } from "@/lib/showback";
import { useLoaded } from "@/lib/use-loaded";
import { formatMb } from "@/lib/vm";
import { describeDevice, describeDisk, describeNic, deviceSlot } from "@/lib/vm-devices";
import { closedReason } from "@/lib/vm-actions";
import { useVmTasks } from "@/lib/vm-tasks-context";
import type { Vm } from "@/types/vm";

interface Props {
  vm: Vm;
  tenantId: string | null;
  onStarted: () => void;
}

type DialogKind = "disk" | "nic" | "device";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function DeviceList({
  title,
  empty,
  children,
  action,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
  action?: ReactNode;
}) {
  return (
    <section className="py-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-console-muted">{title}</h3>
        {action}
      </div>
      {children.length > 0 ? (
        <ul className="divide-y divide-console-separator">{children}</ul>
      ) : (
        <p className="text-sm text-content">{empty}</p>
      )}
    </section>
  );
}

function DeviceRow({
  text,
  remove,
}: {
  text: string;
  /** Absent for a device that cannot be removed. */
  remove?: { label: string; title?: string; disabled: boolean; onClick: () => void };
}) {
  return (
    <li className="flex min-h-10 items-center justify-between gap-3 py-1 text-sm text-content">
      <span className="min-w-0 break-words">{text}</span>
      {remove && (
        <button
          type="button"
          aria-label={remove.label}
          title={remove.title ?? remove.label}
          disabled={remove.disabled}
          onClick={remove.onClick}
          className="rounded-lg p-2 text-console-muted transition-colors hover:bg-sunken hover:text-content disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Trash2 size={16} aria-hidden />
        </button>
      )}
    </li>
  );
}

function DialogButtons({
  submitting,
  disabled,
  label,
  onCancel,
}: {
  submitting: boolean;
  disabled: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <Button variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" disabled={disabled || submitting}>
        {submitting ? "Sending…" : label}
      </Button>
    </div>
  );
}

/** Sends a dialog's request, closing it on success and keeping it open with the reason if not. */
function useSubmit(onDone: (response: VmOperationResponse) => void) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent, send: () => Promise<VmOperationResponse>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      onDone(await send());
    } catch (e) {
      setError(errorText(e));
      setSubmitting(false);
    }
  };
  return { submitting, error, submit };
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-error-600">
      {error}
    </p>
  ) : null;
}

/** The datacenter that the VM runs in, which the API names only by the tenant's grant. */
function useVmDatacenter(tenantId: string, grantId: string | undefined) {
  const load = useCallback(async () => {
    const datacenters = await fetchTenantDatacenters(tenantId);
    return datacenters.find((datacenter) => datacenter.grantId === grantId)?.id ?? null;
  }, [tenantId, grantId]);
  return useLoaded(load);
}

function AddDiskDialog({
  vm,
  tenantId,
  onClose,
  onAdded,
}: {
  vm: Vm;
  tenantId: string;
  onClose: () => void;
  onAdded: (response: VmOperationResponse) => void;
}) {
  const [sizeGb, setSizeGb] = useState("20");
  const [storageClass, setStorageClass] = useState("");
  const [held, setHeld] = useState<HeldRequest | null>(null);
  const { submitting, error, submit } = useSubmit((response) =>
    response.approval ? setHeld(response.approval) : onAdded(response)
  );
  const size = Number(sizeGb);
  const isValid = Number.isInteger(size) && size >= 1;
  const defaultClass = vm.spec?.storage?.vmStorageClass;

  const datacenter = useVmDatacenter(tenantId, vm.tenant_datacenter_grant_id);
  const datacenterId = datacenter.data;
  const loadClasses = useCallback(
    () => fetchVmStorageClasses(tenantId, datacenterId!),
    [tenantId, datacenterId]
  );
  // The class is optional, so the dialog also works without the list.
  const classes = useLoaded(datacenterId ? loadClasses : null).data ?? [];

  const disks = [
    ...(vm.spec?.storage?.disks ?? []),
    { sizeMb: size * 1024, storageClass: storageClass || undefined },
  ];
  const estimate = useEstimate(
    isValid
      ? vmEstimate(tenantId, [
          {
            vmId: vm.id,
            cpus: vm.spec?.compute?.cpus ?? 1,
            memoryMb: vm.spec?.compute?.memorySizeMb ?? 1,
            disks: disks.map((disk) => ({
              sizeMb: disk.sizeMb,
              storageClass: disk.storageClass ?? defaultClass ?? undefined,
            })),
          },
        ])
      : null
  );
  const approval = useApprovalNote(estimate?.approval);

  if (held) return <HeldDialog held={held} onClose={onClose} />;

  return (
    <Modal isOpen onClose={onClose} title={`Add disk — ${vm.name}`}>
      <form
        className="space-y-4"
        onSubmit={(event) =>
          void submit(event, () =>
            addVmDisk(tenantId, vm.id, {
              sizeMb: size * 1024,
              storageClass: storageClass || undefined,
              approvalNote: approval.note,
            })
          )
        }
      >
        <ErrorLine error={error} />
        <Input
          label="Size (GB)"
          type="number"
          min={1}
          value={sizeGb}
          onChange={(e) => setSizeGb(e.target.value)}
          fullWidth
        />
        {classes.length > 0 && (
          <Select
            label="Storage class"
            placeholder=""
            value={storageClass}
            onChange={setStorageClass}
            options={[
              { value: "", label: defaultClass ? `Default (${defaultClass})` : "Default" },
              ...classes.map((name) => ({ value: name, label: name })),
            ]}
            fullWidth
          />
        )}
        <p className="text-sm text-console-muted">
          The disk is empty. Partition and format it inside the VM.
        </p>
        <PluginNotes preview={estimate?.preview} failed={estimate?.previewFailed} />
        <ApprovalNotice
          forecast={estimate?.approval}
          note={approval.text}
          onNoteChange={approval.setText}
          disabled={submitting}
        />
        <DialogButtons
          submitting={submitting}
          disabled={!isValid}
          label={approval.isNeeded ? "Request approval" : "Add disk"}
          onCancel={onClose}
        />
      </form>
    </Modal>
  );
}

function AddNicDialog({
  vm,
  tenantId,
  onClose,
  onAdded,
}: {
  vm: Vm;
  tenantId: string;
  onClose: () => void;
  onAdded: (response: VmOperationResponse) => void;
}) {
  const [subnetId, setSubnetId] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const { submitting, error, submit } = useSubmit(onAdded);

  const datacenter = useVmDatacenter(tenantId, vm.tenant_datacenter_grant_id);
  const choices = useSubnetChoices(tenantId, datacenter.data ?? undefined);
  const subnets = datacenter.loaded && !datacenter.data ? [] : choices.data;
  const subnet = subnets?.find((candidate) => candidate.id === subnetId);
  const failure = datacenter.error ?? choices.error;
  const loadError = failure ? errorText(failure) : null;

  return (
    <Modal isOpen onClose={onClose} title={`Add network card — ${vm.name}`}>
      <form
        className="space-y-4"
        onSubmit={(event) =>
          void submit(event, () =>
            addVmNic(tenantId, vm.id, {
              subnetId,
              securityGroupIds: groups.length > 0 ? groups : undefined,
            })
          )
        }
      >
        <ErrorLine error={error ?? loadError} />
        {subnets === null && !loadError ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
          </div>
        ) : subnets?.length === 0 ? (
          <p className="text-sm text-content">There is no active subnet to connect to.</p>
        ) : (
          <Select
            label="Subnet"
            placeholder="Select a subnet"
            value={subnetId}
            onChange={(id) => {
              setSubnetId(id);
              // Security groups belong to the VPC of the subnet.
              setGroups([]);
            }}
            options={(subnets ?? []).map(({ id, vpcName, name, cidr }) => ({
              value: id,
              label: `${vpcName} / ${name} (${cidr})`,
            }))}
            fullWidth
          />
        )}
        {subnet && subnet.securityGroups.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-content">Security groups</legend>
            <div className="space-y-1.5">
              {subnet.securityGroups.map(({ id, name }) => (
                <Checkbox
                  key={id}
                  size="sm"
                  label={name}
                  checked={groups.includes(id)}
                  onChange={(event) =>
                    setGroups(
                      event.target.checked
                        ? [...groups, id]
                        : groups.filter((group) => group !== id)
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
        )}
        <p className="text-sm text-console-muted">
          You may have to configure the new card inside the VM.
        </p>
        <DialogButtons
          submitting={submitting}
          disabled={!subnet}
          label="Add network card"
          onCancel={onClose}
        />
      </form>
    </Modal>
  );
}

function AddDeviceDialog({
  vm,
  tenantId,
  hardware,
  onClose,
  onAdded,
}: {
  vm: Vm;
  tenantId: string;
  hardware: TenantHardware | null;
  onClose: () => void;
  onAdded: (response: VmOperationResponse) => void;
}) {
  const [type, setType] = useState("");
  const [held, setHeld] = useState<HeldRequest | null>(null);
  const { submitting, error, submit } = useSubmit((response) =>
    response.approval ? setHeld(response.approval) : onAdded(response)
  );
  const types = usableDevices(hardware).map((device) => ({
    ...device,
    problem: !device.available
      ? "no server has one"
      : device.left === 0
        ? "none left in the limit"
        : needsStop(device.kind, vm) && "stop the VM first",
  }));
  const chosen = types.find(({ name, problem }) => name === type && !problem);
  const estimate = useEstimate(
    chosen
      ? vmEstimate(tenantId, [
          {
            vmId: vm.id,
            cpus: vm.spec?.compute?.cpus ?? 1,
            memoryMb: vm.spec?.compute?.memorySizeMb ?? 1,
            disks: (vm.spec?.storage?.disks ?? []).map((disk) => ({
              sizeMb: disk.sizeMb,
              storageClass: disk.storageClass ?? vm.spec?.storage?.vmStorageClass ?? undefined,
            })),
            devices: [
              ...(vm.spec?.devices ?? []).map(({ type, count }) => ({ type, count: count ?? 1 })),
              { type: chosen.name, count: 1 },
            ],
          },
        ])
      : null
  );
  const hasPci = vm.devices?.some(({ kind }) => kind === "PCI");

  if (held) return <HeldDialog held={held} onClose={onClose} />;

  return (
    <Modal isOpen onClose={onClose} title={`Add device — ${vm.name}`}>
      <form
        className="space-y-4"
        onSubmit={(event) =>
          void submit(event, () => addVmDevice(tenantId, vm.id, chosen?.name ?? ""))
        }
      >
        <ErrorLine error={error} />
        <Select
          label="Device"
          placeholder="Select a device"
          value={type}
          onChange={setType}
          options={types.map(({ name, description, limit, left, problem }) => ({
            value: name,
            label: `${name}${description ? `: ${description}` : ""} (${
              problem || `${left} of ${limit} left for this tenant`
            })`,
            disabled: Boolean(problem),
          }))}
          fullWidth
        />
        <p className="text-sm text-console-muted">
          The VM has it for itself, also while it is stopped. With a device, the VM cannot be
          suspended.
        </p>
        {chosen?.kind === "PCI" && !hasPci && (
          <p className="text-sm text-content">
            Some cards need a VM that was created with them. If the system in this VM does not find
            the card, create a new VM with it.
          </p>
        )}
        <PluginNotes preview={estimate?.preview} failed={estimate?.previewFailed} />
        <DialogButtons
          submitting={submitting}
          disabled={!chosen}
          label="Add device"
          onCancel={onClose}
        />
      </form>
    </Modal>
  );
}

/** What a VM has plugged in, with adding and removing while it is running or stopped. */
export function VmDevicesCard({ vm, tenantId, onStarted }: Props) {
  const { can } = useCapabilities();
  const { follow, reportRefused } = useVmTasks();
  const [dialog, setDialog] = useState<DialogKind | null>(null);

  const disks = vm.spec?.storage?.disks ?? [];
  const nics = vm.spec?.network?.nics ?? [];
  const devices = vm.devices ?? [];
  // The same permission as attaching an ISO: both change what the VM has plugged in.
  const mayChange = Boolean(tenantId) && can("vm", "attachIso");
  const isOff = Boolean(vm.current_task) || (vm.status !== "ACTIVE" && vm.status !== "STOPPED");

  const hasDeviceTypes = useProductInfo().hasCapability(DEVICE_TYPES);
  const grantId = vm.tenant_datacenter_grant_id;
  const loadHardware = useCallback(async () => {
    const datacenters = await fetchTenantDatacenters(tenantId!);
    const datacenter = datacenters.find((candidate) => candidate.grantId === grantId);
    return datacenter ? fetchTenantHardware(tenantId!, datacenter.id) : null;
  }, [tenantId, grantId]);
  // Without an answer, the devices that the VM has are still there to see and remove.
  const { data: hardware, reload: reloadHardware } = useLoaded(
    hasDeviceTypes && mayChange ? loadHardware : null
  );
  const canUseDevices = usableDevices(hardware).length > 0;

  const followJob = (jobType: string, jobId: string) => {
    follow({ jobId, jobType, vmId: vm.id, vmName: vm.name });
    onStarted();
  };

  const remove = async (
    jobType: string,
    question: string,
    send: (tenant: string) => Promise<VmOperationResponse>
  ) => {
    if (!tenantId || !window.confirm(question)) return;
    try {
      const { operation_id } = await send(tenantId);
      followJob(jobType, operation_id);
    } catch (error) {
      reportRefused({ jobType, vmId: vm.id, vmName: vm.name }, error);
    }
  };

  const closed = {
    disk: closedReason(vm, "DISKS"),
    nic: closedReason(vm, "NETWORK_CARDS"),
    device: closedReason(vm, "DEVICES"),
  };

  const addButton = (label: string, kind: DialogKind) =>
    mayChange && (
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<Plus size={16} aria-hidden />}
        disabled={isOff || Boolean(closed[kind])}
        title={closed[kind]}
        onClick={() => {
          // What is left in the limit changes.
          if (kind === "device") void reloadHardware();
          setDialog(kind);
        }}
      >
        {label}
      </Button>
    );

  const added = (jobType: string) => (response: VmOperationResponse) => {
    setDialog(null);
    followJob(jobType, response.operation_id);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {devices.length > 0 || canUseDevices
            ? "Disks, network cards and devices"
            : "Disks and network cards"}
        </CardTitle>
      </CardHeader>
      <CardContent className="py-2">
        <DeviceList title="Disks" empty="—" action={addButton("Add disk", "disk")}>
          {disks.map((disk, index) => {
            const slot = deviceSlot(disk, index);
            const size = formatMb(disk.sizeMb);
            return (
              <DeviceRow
                key={slot}
                text={describeDisk(disk, index, vm.spec?.storage?.vmStorageClass)}
                remove={
                  mayChange && slot !== 0 && !disk.fixed
                    ? {
                        label: `Remove the ${size} disk`,
                        disabled: isOff || Boolean(disk.state || closed.disk),
                        onClick: () =>
                          void remove(
                            "VM_REMOVE_DISK",
                            `Remove the ${size} disk from "${vm.name}"? Its data is deleted.`,
                            (tenant) => removeVmDisk(tenant, vm.id, slot)
                          ),
                      }
                    : undefined
                }
              />
            );
          })}
        </DeviceList>
        <DeviceList
          title="Network cards"
          empty="One, on the default network"
          action={addButton("Add network card", "nic")}
        >
          {nics.map((nic, index) => {
            const slot = deviceSlot(nic, index);
            return (
              <DeviceRow
                key={slot}
                text={describeNic(nic)}
                remove={
                  mayChange && nics.length > 1
                    ? {
                        label: `Remove network card ${index + 1}`,
                        disabled: isOff || Boolean(nic.state || closed.nic),
                        onClick: () =>
                          void remove(
                            "VM_REMOVE_NIC",
                            `Remove network card ${index + 1} from "${vm.name}"?`,
                            (tenant) => removeVmNic(tenant, vm.id, slot)
                          ),
                      }
                    : undefined
                }
              />
            );
          })}
        </DeviceList>
        {(devices.length > 0 || canUseDevices) && (
          <DeviceList
            title="USB and PCI devices"
            empty="None"
            action={canUseDevices && addButton("Add device", "device")}
          >
            {devices.map((device) => {
              const waits = needsStop(device.kind, vm);
              const isRunning = vm.status === "ACTIVE";
              return (
                <DeviceRow
                  key={device.slot}
                  text={describeDevice(device)}
                  remove={
                    mayChange
                      ? {
                          label: `Remove the device ${device.type}`,
                          title: closed.device ?? (waits ? "Stop the VM first" : undefined),
                          disabled: isOff || Boolean(device.state || closed.device || waits),
                          onClick: () =>
                            void remove(
                              "VM_REMOVE_DEVICE",
                              `Remove ${device.type} from "${vm.name}"?${
                                isRunning ? " It disappears from the running VM at once." : ""
                              }`,
                              (tenant) => removeVmDevice(tenant, vm.id, device.slot)
                            ),
                        }
                      : undefined
                  }
                />
              );
            })}
          </DeviceList>
        )}
      </CardContent>
      {tenantId && dialog === "disk" && (
        <AddDiskDialog
          vm={vm}
          tenantId={tenantId}
          onClose={() => setDialog(null)}
          onAdded={added("VM_ADD_DISK")}
        />
      )}
      {tenantId && dialog === "nic" && (
        <AddNicDialog
          vm={vm}
          tenantId={tenantId}
          onClose={() => setDialog(null)}
          onAdded={added("VM_ADD_NIC")}
        />
      )}
      {tenantId && dialog === "device" && (
        <AddDeviceDialog
          vm={vm}
          tenantId={tenantId}
          hardware={hardware}
          onClose={() => setDialog(null)}
          onAdded={added("VM_ADD_DEVICE")}
        />
      )}
    </Card>
  );
}
