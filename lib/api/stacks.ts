import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { fetchAllPages } from "@/lib/api/networking";
import type { Stack } from "@/types/stack";
import type { Vm } from "@/types/vm";

const stacksPath = (tenantId: string, datacenterId: string) =>
  `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/stacks`;

export const fetchStacks = async (tenantId: string, datacenterId: string) =>
  (await fetchAllPages<Stack>(stacksPath(tenantId, datacenterId))).filter(
    (stack) => stack.status !== "DELETING"
  );

export const createStack = (
  tenantId: string,
  datacenterId: string,
  body: { name: string; description?: string; expiresAt?: string }
) => apiPost<Stack>(stacksPath(tenantId, datacenterId), body);

/** One stack. */
export function stackApi(tenantId: string, datacenterId: string, stackId: string) {
  const path = `${stacksPath(tenantId, datacenterId)}/${stackId}`;
  return {
    get: () => apiGet<Stack>(path),
    update: (body: { name: string; description: string }) => apiPut<Stack>(path, body),
    remove: () => apiDelete(path),
    vms: () => fetchAllPages<Vm>(`${path}/vms`),
  };
}
