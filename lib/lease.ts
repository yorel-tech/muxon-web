import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import type { Lease } from "@/types/vm";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** From when on an approaching expiry date is pointed out. The first warning email is as early. */
const SOON = 7 * DAY;

/** The capability of an edition that has lease rules. */
export const LEASE_RULES = "governance.leases";

/** Lease rules of a tenant (Enterprise). A missing value means that there is no such rule. */
export interface LeaseRules {
  defaultDays?: number | null;
  maxDays?: number | null;
  maxRenewals?: number | null;
  deleteAfterDays?: number | null;
}

/** API path of a VM or stack that can have an expiry date. */
export const vmPath = (tenantId: string, vmId: string) => `/api/v1/tenants/${tenantId}/vms/${vmId}`;
export const stackPath = (tenantId: string, datacenterId: string, stackId: string) =>
  `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/stacks/${stackId}`;

export function setExpiry(path: string, expiresAt: Date): Promise<Lease> {
  return apiPut<Lease>(`${path}/lease`, { expiresAt: expiresAt.toISOString() });
}

export function removeExpiry(path: string): Promise<void> {
  return apiDelete(`${path}/lease`);
}

/** The rules that apply to the users of a tenant. */
export function fetchOwnLeaseRules(tenantId: string): Promise<LeaseRules> {
  return apiGet<LeaseRules>(`/api/v1/tenants/${tenantId}/lease-rules`);
}

/** The same rules, for the system administrators who set them. */
export function fetchLeaseRules(tenantId: string): Promise<LeaseRules> {
  return apiGet<LeaseRules>(`/api/v1/lease-rules/${tenantId}`);
}

export function saveLeaseRules(tenantId: string, rules: LeaseRules): Promise<LeaseRules> {
  return apiPut<LeaseRules>(`/api/v1/lease-rules/${tenantId}`, rules);
}

/** Gives an expiry date to the VMs and stacks that have none. */
export function applyLeaseRules(tenantId: string): Promise<{ changed: number }> {
  return apiPost<{ changed: number }>(`/api/v1/lease-rules/${tenantId}/apply`);
}

export function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY);
}

/** Value of a `datetime-local` input, which is in the user's time zone. */
export function toDateTimeInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 16);
}

export function isExpiringSoon(lease: Lease): boolean {
  return !lease.expired && Date.parse(lease.expiresAt) - Date.now() <= SOON;
}

/** Such as "Expires in 3 days". */
export function expiryLabel(lease: Lease): string {
  if (lease.expired) return "Expired";
  const left = Math.max(0, Date.parse(lease.expiresAt) - Date.now());
  if (left < HOUR) return "Expires within an hour";
  const [count, unit] =
    left < 2 * DAY ? [Math.floor(left / HOUR), "hour"] : [Math.floor(left / DAY), "day"];
  return `Expires in ${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** Days that a VM or stack gets when its creator picks no date, or null for no date. */
export function daysWithoutDate(rules: LeaseRules | null): number | null {
  return rules?.defaultDays ?? rules?.maxDays ?? null;
}

/** What an expiry date does, for the forms that create something. */
export function newExpiryHint(kind: "VM" | "STACK", rules: LeaseRules | null): string {
  const days = daysWithoutDate(rules);
  const stopped = kind === "STACK" ? "All VMs of the stack are" : "The VM is";
  const without =
    days === null
      ? `Leave empty for a ${kind === "STACK" ? "stack" : "VM"} that does not expire.`
      : `Without a date it expires after ${days} days.`;
  return `${stopped} stopped at this time. ${without}`;
}
