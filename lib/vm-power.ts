import type { Vm } from "@/types/vm";

export type VmPowerAction = "start" | "stop" | "restart" | "delete";

/** The job that Core starts for each action. */
export const POWER_JOB_TYPES: Record<VmPowerAction, string> = {
  start: "VM_START",
  stop: "VM_STOP",
  restart: "VM_RESTART",
  delete: "VM_DELETE",
};

/**
 * The actions that fit the VM's status and that the user may take. Core restarts a VM in any state,
 * and a restart is the way out of ERROR after a failed operation. A deleted VM stays in the list,
 * and nothing can be done with it.
 */
export function powerActions(
  vm: Pick<Vm, "status">,
  can: (bucket: string, flag: string) => boolean
): VmPowerAction[] {
  const actions: VmPowerAction[] = [];
  if (vm.status === "STOPPED" && can("vm", "start")) actions.push("start");
  if (vm.status === "ACTIVE" && can("vm", "stop")) actions.push("stop");
  if (["ACTIVE", "SUSPENDED", "ERROR"].includes(vm.status) && can("vm", "start")) {
    actions.push("restart");
  }
  if (!["DELETING", "DELETED"].includes(vm.status) && can("vm", "delete")) actions.push("delete");
  return actions;
}
