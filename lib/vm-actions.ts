import type { Vm, VmAction } from "@/types/vm";

/** What the blueprint of a VM can close. Power, console and expiry date are always open. */
export const VM_ACTIONS: { value: VmAction; label: string }[] = [
  { value: "RESIZE", label: "Resize" },
  { value: "DISKS", label: "Add and remove disks" },
  { value: "NETWORK_CARDS", label: "Add and remove network cards" },
  { value: "DEVICES", label: "Add and remove USB and PCI devices" },
  { value: "SNAPSHOTS", label: "Take, revert to and delete snapshots" },
  { value: "ISO", label: "Attach and eject ISOs" },
  { value: "PUBLISH_TEMPLATE", label: "Publish as a template" },
  { value: "DELETE", label: "Delete the VM" },
];

export const CLOSED_BY_BLUEPRINT = "The blueprint of this VM does not allow this.";

type Restricted = Pick<Vm, "restricted_actions">;

/** Why the user cannot take an action whatever their role, or undefined if nothing is against it. */
export function closedReason(vm: Restricted, action: VmAction): string | undefined {
  return vm.restricted_actions?.includes(action) ? CLOSED_BY_BLUEPRINT : undefined;
}

/** Names what is closed, or null if nothing is. */
export function describeClosed(vm: Restricted): string | null {
  const closed = VM_ACTIONS.filter(({ value }) => vm.restricted_actions?.includes(value));
  if (closed.length === 0) return null;
  const names = closed.map(({ label }) => label.charAt(0).toLowerCase() + label.slice(1));
  return `The blueprint of this VM does not allow: ${names.join("; ")}.`;
}
