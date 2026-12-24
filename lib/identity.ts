import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";

/** An account in the identity provider. Directory accounts come from Active Directory or LDAP. */
export interface Account {
  id: string;
  username: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  enabled: boolean;
  source: "local" | "directory";
}

export interface AccountPage {
  items: Account[];
  total: number;
}

export interface NewAccount {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  temporary: boolean;
}

export function fetchAccounts(q: string, page: number, perPage: number): Promise<AccountPage> {
  const params = new URLSearchParams({ page: String(page), perPage: String(perPage) });
  if (q.trim()) params.set("q", q.trim());
  return apiGet<AccountPage>(`/api/v1/accounts?${params}`);
}

export async function createAccount(account: NewAccount): Promise<void> {
  await apiPost("/api/v1/accounts", account);
}

export async function setAccountEnabled(id: string, enabled: boolean): Promise<void> {
  await apiPatch(`/api/v1/accounts/${id}`, { enabled });
}

export async function setAccountPassword(
  id: string,
  password: string,
  temporary: boolean
): Promise<void> {
  await apiPut(`/api/v1/accounts/${id}/password`, { password, temporary });
}

export async function deleteAccount(id: string): Promise<void> {
  await apiDelete(`/api/v1/accounts/${id}`);
}

export type DirectoryType = "active_directory" | "ldap";

export interface DirectorySettings {
  type: DirectoryType;
  connectionUrl: string;
  startTls?: boolean;
  bindDn: string;
  bindPassword?: string;
  usersDn: string;
  groupsDn?: string;
  usernameAttribute?: string;
  userFilter?: string;
}

export type Directory = Partial<DirectorySettings> & { configured: boolean };

export interface DirectoryGroup {
  name: string;
  path: string;
}

export interface GroupMapping {
  id: string;
  group: string;
  roleName: string;
  scopeType: "system" | "tenant";
  tenantId?: string;
  tenantName?: string;
}

export function fetchDirectory(): Promise<Directory> {
  return apiGet<Directory>("/api/v1/directory");
}

export async function saveDirectory(settings: DirectorySettings): Promise<void> {
  await apiPut("/api/v1/directory", settings);
}

export function testDirectory(
  settings: DirectorySettings
): Promise<{ success: boolean; message: string }> {
  return apiPost("/api/v1/directory/test", settings);
}

export async function syncDirectory(): Promise<void> {
  await apiPost("/api/v1/directory/sync", {});
}

export async function disconnectDirectory(): Promise<void> {
  await apiDelete("/api/v1/directory");
}

export async function fetchDirectoryGroups(q: string): Promise<DirectoryGroup[]> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  const data = await apiGet<{ items?: DirectoryGroup[] }>(`/api/v1/directory/groups${query}`);
  return data.items ?? [];
}

export async function fetchGroupMappings(): Promise<GroupMapping[]> {
  const data = await apiGet<{ items?: GroupMapping[] }>("/api/v1/directory/group-mappings");
  return data.items ?? [];
}

export async function createGroupMapping(
  mapping: Omit<GroupMapping, "id" | "tenantName">
): Promise<void> {
  await apiPost("/api/v1/directory/group-mappings", mapping);
}

export async function deleteGroupMapping(id: string): Promise<void> {
  await apiDelete(`/api/v1/directory/group-mappings/${id}`);
}
