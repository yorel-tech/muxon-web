import { apiGet, apiPut } from "@/lib/api";

export type RepairState = "ON" | "OFF" | "PAUSED" | "STOPPED_AFTER_FAILURES" | "LICENSE";

/** What an administrator decides about automatic repair. */
export interface RepairSettings {
  automatic: boolean;
  /** Also repairs rules that only hold when possible. */
  preferences: boolean;
  copyLocalDisks: boolean;
  pausedUntil?: string | null;
}

export interface RepairStatus extends RepairSettings {
  /** Whether Muxon repairs now, and if not, why. */
  state: RepairState;
}

const path = (datacenterId: string) => `/api/v1/datacenters/${datacenterId}/repair`;

export const fetchRepair = (datacenterId: string) => apiGet<RepairStatus>(path(datacenterId));

export const saveRepair = (datacenterId: string, settings: RepairSettings) =>
  apiPut<RepairStatus>(path(datacenterId), settings);

export const settingsOf = ({
  automatic,
  preferences,
  copyLocalDisks,
  pausedUntil,
}: RepairStatus): RepairSettings => ({ automatic, preferences, copyLocalDisks, pausedUntil });

/** One sentence on what Muxon does by itself now. */
export function describeRepair(
  { state, preferences, copyLocalDisks, pausedUntil }: RepairStatus,
  formatTime: (time: string) => string
): string {
  switch (state) {
    case "OFF":
      return "Muxon moves VMs only when you choose Fix.";
    case "PAUSED":
      return `Paused until ${formatTime(pausedUntil ?? "")}. Muxon moves nothing by itself until then.`;
    case "STOPPED_AFTER_FAILURES":
      return "Stopped, because the last moves failed. Check the Moves tab, then start it again.";
    case "LICENSE":
      return "Stopped, because the license is read-only. You can still fix VMs by hand.";
    default:
      return [
        "Muxon moves a VM 15 minutes after it breaks a rule.",
        preferences ? "Rules that hold when possible count too." : "",
        copyLocalDisks
          ? "VMs with local disks are copied."
          : "VMs with local disks are left to you.",
      ]
        .filter(Boolean)
        .join(" ");
  }
}

/** How long a new pause lasts, in hours. "keep" leaves the pause as it is. */
export const PAUSES = [
  { value: "1", label: "Pause for 1 hour" },
  { value: "2", label: "Pause for 2 hours" },
  { value: "8", label: "Pause for 8 hours" },
  { value: "24", label: "Pause for 24 hours" },
];

export function pauseEnd(choice: string, current: string | null | undefined, now: Date) {
  if (choice === "keep") return current ?? null;
  return choice === "" ? null : new Date(now.getTime() + Number(choice) * 3_600_000).toISOString();
}
