import { apiGet, apiPost } from "@/lib/api";
import { DEFAULT_IDP_ID } from "@/lib/idp";

/** A user as the identity provider knows them. `sub` is the provider's ID. */
export interface IdpUser {
  sub: string;
  preferredUsername: string;
  email?: string;
  name?: string;
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  scopeType?: string;
  /** True for built-in roles. */
  immutable?: boolean;
}

/** Where a user is being given a role. */
export type UserScope = { type: "system" } | { type: "tenant"; tenantId: string };

/** The first matches only: a directory can hold more users than a list should show. */
export async function fetchIdpUsers(q = "", idpId: string = DEFAULT_IDP_ID): Promise<IdpUser[]> {
  const query = q.trim() ? `&q=${encodeURIComponent(q.trim())}` : "";
  const data = await apiGet(`/api/v1/idps/${idpId}/users?perPage=100${query}`);
  const items = Array.isArray(data) ? data : (data?.items ?? []);
  return items.map((user: any) => ({
    sub: user.sub,
    preferredUsername: user.preferredUsername || user.preferred_username,
    email: user.email,
    name: user.name,
  }));
}

/** Roles that can be given in this scope. */
export async function fetchRoles(scope: UserScope): Promise<Role[]> {
  // Tenant administrators cannot read the platform's list, so a tenant has its own.
  const path =
    scope.type === "system" ? "/api/v1/roles" : `/api/v1/tenants/${scope.tenantId}/roles`;
  const data = await apiGet(path);
  const roles: Role[] = Array.isArray(data) ? data : (data?.items ?? []);
  return roles.filter((role) => (role.scopeType === "system") === (scope.type === "system"));
}

export async function addUsers(
  scope: UserScope,
  subs: string[],
  roleName: string,
  expiresAt?: Date
): Promise<void> {
  const path =
    scope.type === "system" ? "/api/v1/system-users" : `/api/v1/tenants/${scope.tenantId}/users`;
  await apiPost(path, {
    bindings: subs.map((subjectId) => ({
      roleName,
      subjectType: "user",
      subjectId,
      scopeType: scope.type,
      ...(scope.type === "tenant" ? { scopeId: scope.tenantId } : {}),
      ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
    })),
  });
}
