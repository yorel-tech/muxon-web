import { ApiError, apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import type { HeldRequest } from "@/lib/approvals";
import type { BlueprintDeployBody, BlueprintDeployment } from "@/types/blueprint";
import type {
  BlueprintContent,
  BlueprintDraft,
  BlueprintSharing,
  ManagedBlueprint,
  ManagedBlueprintList,
  OfferedBlueprint,
  StackBlueprint,
  VersionSummary,
} from "@/types/published-blueprint";

/** The blueprints that one owner publishes. Null is the platform. */
export function authoring(tenantId: string | null) {
  const base = tenantId
    ? `/api/v1/tenants/${tenantId}/managed-blueprints`
    : "/api/v1/published-blueprints";
  return {
    list: () => apiGet<ManagedBlueprintList>(base),
    get: (id: string) => apiGet<ManagedBlueprint>(`${base}/${id}`),
    create: (draft: BlueprintDraft) => apiPost<ManagedBlueprint>(base, draft),
    save: (id: string, draft: BlueprintDraft) => apiPut<ManagedBlueprint>(`${base}/${id}`, draft),
    remove: (id: string) => apiDelete<void>(`${base}/${id}`),
    /** Answers with the new version, or with the approval that it waits for. */
    publish: (id: string, body: { revision: number; notes?: string }) =>
      apiPost<Partial<VersionSummary> & { approval?: HeldRequest }>(`${base}/${id}/versions`, body),
    version: (id: string, number: number) =>
      apiGet<BlueprintContent>(`${base}/${id}/versions/${number}`),
    retire: (id: string, number: number) =>
      apiPost<unknown>(`${base}/${id}/versions/${number}/retire`),
    restore: (id: string, number: number) =>
      apiPost<unknown>(`${base}/${id}/versions/${number}/restore`),
  };
}

/** Only a blueprint of the platform can be shared. */
export const shareBlueprint = (id: string, sharing: BlueprintSharing) =>
  apiPut<ManagedBlueprint>(`/api/v1/published-blueprints/${id}/sharing`, sharing);

const SETTINGS = "/api/v1/blueprint-settings";

export const saveBlueprintSettings = (settings: { publishNeedsApproval: boolean }) =>
  apiPut<{ publishNeedsApproval: boolean }>(SETTINGS, settings);

export const offeredPath = (tenantId: string) => `/api/v1/tenants/${tenantId}/published-blueprints`;

export const fetchOfferedBlueprints = (tenantId: string) =>
  apiGet<OfferedBlueprint[]>(offeredPath(tenantId));

export const deployPublishedBlueprint = (tenantId: string, id: string, body: BlueprintDeployBody) =>
  apiPost<BlueprintDeployment>(`${offeredPath(tenantId)}/${id}/deploy`, body);

/** The published blueprint of a stack, or null if the stack is not from one. */
export async function fetchStackBlueprint(
  tenantId: string,
  stackId: string
): Promise<StackBlueprint | null> {
  try {
    return await apiGet(`/api/v1/tenants/${tenantId}/stacks/${stackId}/published-blueprint`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
