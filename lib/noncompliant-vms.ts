import { apiGet, apiPost } from "@/lib/api";
import type { Named } from "@/lib/placement";
import { describeCopy, type MoveReadiness, type VmMove } from "@/lib/vm-moves";

export type BreakCause = "MOVED_OUTSIDE" | "POLICY_CHANGED" | "GROUP_CHANGED" | "UNKNOWN";

export interface BrokenRule {
  kind: "GROUP" | "POLICY" | "CPU_TYPE";
  id?: string | null;
  name: string;
  /** False when the rule only holds when possible. */
  required: boolean;
  groupRule?: "APART" | "TOGETHER" | null;
}

/** What a fix would do now. */
export interface ComplianceFix {
  state: MoveReadiness;
  reasons: string[];
  targetNode?: Named | null;
  localDiskBytes?: number | null;
}

export interface NoncompliantVm {
  vmId: string;
  vmName: string;
  tenantId: string;
  tenantName: string;
  node: Named;
  state: "NOT_COMPLIANT" | "PREFERENCE_NOT_MET";
  rules: BrokenRule[];
  since: string;
  cause: BreakCause;
  outsideMove?: VmMove | null;
  openMove?: VmMove | null;
  fix?: ComplianceFix | null;
}

export interface NoncompliantVms {
  items: NoncompliantVm[];
  /** Why the fixes could not be checked. */
  fixError?: string | null;
}

interface FixResult {
  vmId: string;
  move?: VmMove | null;
  error?: string | null;
}

/** The hypervisor is asked about each VM, so a request with many would take long. */
const BATCH = 10;

const path = (datacenterId: string) => `/api/v1/datacenters/${datacenterId}/noncompliant-vms`;

/** With the fixes, this asks the hypervisor, which can take a few seconds. */
export const fetchNoncompliantVms = (datacenterId: string, withFix = false) =>
  apiGet<NoncompliantVms>(`${path(datacenterId)}?withFix=${withFix}`);

/** Starts a move for each VM. Returns why the others have none, in words. */
export async function fixVms(datacenterId: string, vms: NoncompliantVm[]): Promise<string[]> {
  const problems: string[] = [];
  for (let start = 0; start < vms.length; start += BATCH) {
    const batch = vms.slice(start, start + BATCH);
    const { items } = await apiPost<{ items: FixResult[] }>(`${path(datacenterId)}/fix`, {
      vmIds: batch.map(({ vmId }) => vmId),
    });
    for (const { vmId, error } of items) {
      if (error) problems.push(`${batch.find((vm) => vm.vmId === vmId)?.vmName}: ${error}`);
    }
  }
  return problems;
}

/** Nobody has started one, and nothing is known that prevents it. */
export const canFix = ({ openMove, fix }: NoncompliantVm) =>
  !openMove && Boolean(fix) && fix?.state !== "NEVER";

export function describeRule({ kind, name, groupRule }: BrokenRule): string {
  if (kind === "GROUP") {
    return `Group “${name}” keeps its VMs ${groupRule === "TOGETHER" ? "together" : "apart"}`;
  }
  return kind === "POLICY" ? `Policy “${name}”` : `CPU type “${name}” does not run on this server`;
}

export function describeCause({ cause, outsideMove }: NoncompliantVm): string {
  switch (cause) {
    case "MOVED_OUTSIDE": {
      const by = outsideMove?.requestedBy ? ` by ${outsideMove.requestedBy}` : "";
      const from = outsideMove?.fromNode ? ` from ${outsideMove.fromNode.name}` : "";
      return `Moved outside Muxon${by}${from}`;
    }
    case "POLICY_CHANGED":
      return "The policy was added or changed";
    case "GROUP_CHANGED":
      return "The group was changed";
    default:
      return "Not known";
  }
}

export function describeFix({ openMove, fix }: NoncompliantVm): string {
  if (openMove) {
    return openMove.state === "WAITING"
      ? "Moves when it is next stopped"
      : `Moving to ${openMove.toNode?.name ?? "another server"}${
          openMove.progressPercentage == null ? "" : `, ${openMove.progressPercentage}%`
        }`;
  }
  if (!fix) return "Not checked";
  if (fix.state === "NEVER") return fix.reasons.join(" ");
  const to = `Move to ${fix.targetNode?.name ?? "another server"}`;
  return fix.state === "WHEN_STOPPED" ? `${to} when it is next stopped` : to;
}

/** What the moves of these VMs copy, in words. */
export const describeCopies = (vms: NoncompliantVm[]) =>
  describeCopy(vms.reduce((sum, { fix }) => sum + (fix?.localDiskBytes ?? 0), 0));
