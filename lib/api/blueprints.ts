import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { fetchAllContentItems, fetchTenantContentLibraries } from "@/lib/api/content-library";
import type {
  Blueprint,
  BlueprintDeployBody,
  BlueprintDeployment,
  BlueprintWriteBody,
} from "@/types/blueprint";

const blueprintsPath = (tenantId: string) => `/api/v1/tenants/${tenantId}/blueprints`;

export async function fetchBlueprints(tenantId: string): Promise<Blueprint[]> {
  return apiGet<Blueprint[]>(blueprintsPath(tenantId));
}

export async function createBlueprint(
  tenantId: string,
  body: BlueprintWriteBody
): Promise<Blueprint> {
  return apiPost<Blueprint>(blueprintsPath(tenantId), body);
}

export async function updateBlueprint(
  tenantId: string,
  blueprintId: string,
  body: BlueprintWriteBody
): Promise<Blueprint> {
  return apiPut<Blueprint>(`${blueprintsPath(tenantId)}/${blueprintId}`, body);
}

export async function deleteBlueprint(tenantId: string, blueprintId: string): Promise<void> {
  await apiDelete(`${blueprintsPath(tenantId)}/${blueprintId}`);
}

export async function deployBlueprint(
  tenantId: string,
  blueprintId: string,
  body: BlueprintDeployBody
): Promise<BlueprintDeployment> {
  return apiPost<BlueprintDeployment>(`${blueprintsPath(tenantId)}/${blueprintId}/deploy`, body);
}

/** Something an input can refer to. */
export interface ReferenceChoice {
  id: string;
  label: string;
}

/** A tenant's access to a datacenter. */
export interface DatacenterGrant {
  id: string;
  datacenterId: string;
  datacenter?: { id: string; name?: string };
  access?: boolean;
}

export async function fetchDatacenterGrants(tenantId: string): Promise<DatacenterGrant[]> {
  const data = await apiGet<{ items?: DatacenterGrant[] }>(
    `/api/v1/tenants/${tenantId}/datacenters?perPage=100`
  );
  return (data.items ?? []).filter((grant) => grant.access !== false);
}

export async function fetchProfileChoices(
  tenantId: string,
  grantId: string
): Promise<ReferenceChoice[]> {
  const data = await apiGet<ReferenceSource[] | { items?: ReferenceSource[] }>(
    `/api/v1/tenants/${tenantId}/compute-profiles?tenantDatacenterGrantId=${grantId}`
  );
  const profiles = Array.isArray(data) ? data : (data.items ?? []);
  return profiles.map((profile) => ({ id: profile.id, label: profile.name }));
}

export async function fetchTemplateChoices(tenantId: string): Promise<ReferenceChoice[]> {
  const libraries = (await fetchTenantContentLibraries(tenantId, 1, 200)).items ?? [];
  const perLibrary = await Promise.all(
    libraries.map(async (library) => {
      const items = await fetchAllContentItems("tenant", library.id, tenantId);
      return items
        .filter((item) => item.contentType === "vm_template")
        .map((item) => ({ id: item.id, label: `${item.name} (${library.name})` }));
    })
  );
  return perLibrary.flat();
}

export async function fetchSubnetChoices(
  tenantId: string,
  datacenterId: string
): Promise<ReferenceChoice[]> {
  const vpcs = await apiGet<ReferenceSource[]>(`/api/v1/tenants/${tenantId}/vpcs`);
  const perVpc = await Promise.all(
    vpcs.map(async (vpc) => {
      const subnets = await apiGet<SubnetSource[]>(
        `/api/v1/tenants/${tenantId}/vpcs/${vpc.id}/subnets`
      );
      return subnets
        .filter((subnet) => !subnet.datacenterId || subnet.datacenterId === datacenterId)
        .map((subnet) => ({
          id: subnet.id,
          label: `${vpc.name}/${subnet.name}${subnet.cidr ? ` (${subnet.cidr})` : ""}`,
        }));
    })
  );
  return perVpc.flat();
}

interface ReferenceSource {
  id: string;
  name: string;
}

interface SubnetSource extends ReferenceSource {
  cidr?: string;
  datacenterId?: string;
}
