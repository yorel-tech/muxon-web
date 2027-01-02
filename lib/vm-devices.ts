import { formatMb } from "@/lib/vm";
import type { DeviceState, VmDevice, VmDisk, VmNic } from "@/types/vm";

const STATE_NAMES: Record<DeviceState, string> = { adding: "adding…", removing: "removing…" };

/** The device number of a disk or network card. Older VMs say it only by the position. */
export function deviceSlot(device: VmDisk | VmNic, index: number): number {
  return device.slot ?? index;
}

export function describeDisk(disk: VmDisk, index: number, defaultClass?: string): string {
  return [
    formatMb(disk.sizeMb),
    disk.storageClass ?? defaultClass,
    index === 0 ? "boot" : null,
    disk.fixed ? "managed on the hypervisor" : null,
    disk.state ? STATE_NAMES[disk.state] : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function describeDevice({ type, kind, shared, state }: VmDevice): string {
  return [type, kind, shared ? "shared" : null, state ? STATE_NAMES[state] : null]
    .filter(Boolean)
    .join(" · ");
}

export function describeNic(nic: VmNic): string {
  const network =
    nic.networkName ?? nic.network ?? (nic.subnetId ? `Subnet ${nic.subnetId}` : "Default");
  const address = nic.ip_address ?? nic.ip_allocation?.toUpperCase();
  return [
    network,
    address,
    nic.macAddress,
    nic.isPrimary ? "primary" : null,
    nic.state ? STATE_NAMES[nic.state] : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
