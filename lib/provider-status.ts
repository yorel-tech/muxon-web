import type { ProviderStatus } from "@/types/provider";

type StatusVariant = "success" | "error" | "warning" | "info" | "default";

const PROVIDER_STATUS: Record<ProviderStatus, { label: string; variant: StatusVariant }> = {
  ACTIVE: { label: "Active", variant: "success" },
  CONNECTING: { label: "Connecting", variant: "info" },
  INACTIVE: { label: "Inactive", variant: "default" },
  DISCONNECTED: { label: "Disconnected", variant: "error" },
  ERROR: { label: "Error", variant: "error" },
};

export function providerStatusDisplay(status?: string): { label: string; variant: StatusVariant } {
  return (
    PROVIDER_STATUS[status as ProviderStatus] ?? { label: status ?? "Unknown", variant: "default" }
  );
}

/** Statuses the backend sets when it cannot reach a provider. */
export function isProviderUnreachable(status?: string): boolean {
  return status === "ERROR" || status === "DISCONNECTED";
}
