/** API tokens and roles, as the Core API describes them. */

export interface ApiToken {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt?: string | null;
  owner?: string | null;
}

export interface RoleDetail {
  id: string;
  name: string;
  description?: string;
  scopeType: "system" | "tenant_global" | "tenant";
  immutable: boolean;
  permissions: string[];
}

export interface PermissionInfo {
  action: string;
  description: string;
  scope: "system" | "tenant" | "tenant_global";
}

export function scopeLabel(scopeType: string): string {
  return scopeType === "system" ? "Platform" : "Tenant";
}

export function formatDate(value?: string | null): string {
  return value ? new Date(value).toLocaleDateString() : "—";
}
