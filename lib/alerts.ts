import { apiGet, apiPost, apiPut } from "@/lib/api";

export type AlertSeverity = "WARNING" | "CRITICAL";

export interface PlatformAlert {
  id: string;
  rule: string;
  severity: AlertSeverity;
  resourceType: string;
  resourceId: string;
  resourceName: string;
  message: string;
  openedAt: string;
  resolvedAt?: string | null;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
}

export interface AlertList {
  items: PlatformAlert[];
  total: number;
}

export interface NotificationSettings {
  emailEnabled: boolean;
  emailRecipients: string[];
  webhookEnabled: boolean;
  webhookUrl?: string | null;
  /** Sent only; the API never returns it. */
  webhookSecret?: string;
  webhookSecretSet?: boolean;
  minimumSeverity: AlertSeverity;
}

const TITLES: Record<string, string> = {
  PROVIDER_ERROR: "Provider connection failed",
  PROVIDER_UNREACHABLE: "Provider is not answering",
  NODE_DOWN: "Node is down",
  CLUSTER_MEMORY_HIGH: "Cluster memory is nearly full",
  CLUSTER_STORAGE_HIGH: "Cluster storage is nearly full",
  VM_ERROR: "VM is in error",
  JOB_FAILED: "Task failed",
  REDUNDANCY_LOST: "A server or copy is missing",
  GUARANTEES_NOT_COVERED: "The servers no longer cover the guarantees",
  EDGE_NODE_UNREACHABLE: "Edge node is not answering",
  EDGE_CERTIFICATE_EXPIRING: "Certificate of an edge node ends soon",
  PLACEMENT_RULE_BROKEN: "VM breaks a placement rule",
  REPAIR_GAVE_UP: "Automatic repair gave up on a VM",
  AUTOMATIC_MOVES_STOPPED: "Automatic moves have stopped",
  PLUGIN_DOWN: "Plugin is not answering",
  PLUGIN_CERTIFICATE_ENDS: "The certificate of a plugin is about to end",
};

export function alertTitle(alert: PlatformAlert): string {
  return `${TITLES[alert.rule] ?? alert.rule}: ${alert.resourceName}`;
}

/** The console page of what the alert is about, where the system portal has one. */
export function alertLink(alert: PlatformAlert): string | null {
  if (alert.resourceType === "PLATFORM") return "/system/servers";
  if (alert.resourceType === "EDGE_NODE") return "/system/networking";
  if (alert.resourceType === "PLUGIN") return "/system/plugins";
  if (alert.resourceType === "DATACENTER") return `/system/datacenters/${alert.resourceId}`;
  return alert.resourceType === "PROVIDER" ? `/system/providers/${alert.resourceId}` : null;
}

export function fetchAlerts(state: "open" | "resolved", perPage = 100): Promise<AlertList> {
  return apiGet<AlertList>(`/api/v1/alerts?state=${state}&per_page=${perPage}`);
}

export function acknowledgeAlert(id: string): Promise<PlatformAlert> {
  return apiPost<PlatformAlert>(`/api/v1/alerts/${id}/acknowledge`);
}

export function fetchNotificationSettings(): Promise<NotificationSettings> {
  return apiGet<NotificationSettings>("/api/v1/alert-notification-settings");
}

export function saveNotificationSettings(
  settings: NotificationSettings
): Promise<NotificationSettings> {
  return apiPut<NotificationSettings>("/api/v1/alert-notification-settings", settings);
}

export function sendTestAlert(): Promise<void> {
  return apiPost<void>("/api/v1/alert-notification-settings/test");
}
