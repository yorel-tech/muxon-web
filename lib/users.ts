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

/** Roles that can be given in this scope. The API returns every role whatever the query says. */
export async function fetchRoles(scope: UserScope["type"]): Promise<Role[]> {
  const data = await apiGet("/api/v1/roles");
  const roles: Role[] = Array.isArray(data) ? data : (data?.items ?? []);
  return roles.filter((role) => (role.scopeType === "system") === (scope === "system"));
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
