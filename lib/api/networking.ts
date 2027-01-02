import { ApiError, apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import type {
  EdgeNode,
  EdgeNodeInput,
  EdgeNodeLocation,
  FabricNetwork,
  FabricNetworkCreate,
  FloatingIp,
  InternetGateway,
  LoadBalancer,
  LoadBalancerListener,
  LoadBalancerScheme,
  LoadBalancerTarget,
  ManagedEdgeNodeInput,
  NatGateway,
  NetworkPolicy,
  PublicAddress,
  PublicIpAssignment,
  PublicIpPool,
  Route,
  RouteTable,
  RouteTargetType,
  SecurityGroup,
  SecurityGroupRule,
  SecurityGroupRuleCreate,
  Subnet,
  SubnetAccess,
  SubnetCreate,
  SubnetPermission,
  TenantDatacenter,
  OutboundBlock,
  Vpc,
} from "@/types/networking";

const PAGE_SIZE = 100;

/** Every item of a list that the API returns in pages. */
export async function fetchAllPages<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const data = await apiGet<{ total?: number; items?: T[] }>(
      `${path}${separator}page=${page}&perPage=${PAGE_SIZE}`
    );
    const next = data?.items ?? [];
    items.push(...next);
    if (next.length === 0 || items.length >= (data.total ?? 0)) return items;
  }
}

export async function fetchTenantDatacenters(tenantId: string): Promise<TenantDatacenter[]> {
  const grants = await fetchAllPages<{
    id: string;
    datacenterId: string;
    datacenter?: { name?: string };
    access?: boolean;
  }>(`/api/v1/tenants/${tenantId}/datacenters`);
  return grants
    .filter((grant) => grant.access !== false)
    .map((grant) => ({
      grantId: grant.id,
      id: grant.datacenterId,
      name: grant.datacenter?.name ?? grant.datacenterId,
    }));
}

const vpcsPath = (tenantId: string) => `/api/v1/tenants/${tenantId}/vpcs`;

export const fetchVpcs = async (tenantId: string) =>
  (await fetchAllPages<Vpc>(vpcsPath(tenantId))).filter((vpc) => vpc.status !== "DELETING");

export const createVpc = (
  tenantId: string,
  body: { name: string; cidr: string; description?: string; outboundAccess?: boolean }
) => apiPost<Vpc>(vpcsPath(tenantId), body);

/** Why outbound access cannot be turned on, for a VPC or for a new one of the tenant. */
export async function fetchOutboundBlock(
  tenantId: string,
  vpcId?: string
): Promise<OutboundBlock | null> {
  if (vpcId) return (await apiGet<Vpc>(`${vpcsPath(tenantId)}/${vpcId}`)).outboundBlockedBy ?? null;
  const list = await apiGet<{ outboundAllowed?: boolean }>(
    `${vpcsPath(tenantId)}?page=1&perPage=1`
  );
  return list.outboundAllowed === false ? "FORBIDDEN" : null;
}

/** The networking resources of one VPC. */
export function vpcApi(tenantId: string, vpcId: string) {
  const vpc = `${vpcsPath(tenantId)}/${vpcId}`;
  const access = (subnetId: string) => `${vpc}/subnets/${subnetId}/access`;
  const routes = (tableId: string) => `${vpc}/route-tables/${tableId}/entries`;
  const rules = (groupId: string) => `${vpc}/security-groups/${groupId}/rules`;
  const balancer = (id: string) => `${vpc}/load-balancers/${id}`;

  return {
    get: () => apiGet<Vpc>(vpc),
    update: (body: { name: string; description: string; outboundAccess?: boolean }) =>
      apiPut<Vpc>(vpc, body),
    remove: () => apiDelete(vpc),

    subnets: () => fetchAllPages<Subnet>(`${vpc}/subnets`),
    createSubnet: (body: SubnetCreate) => apiPost<Subnet>(`${vpc}/subnets`, body),
    deleteSubnet: (id: string) => apiDelete(`${vpc}/subnets/${id}`),
    subnetAccess: (subnetId: string) => apiGet<SubnetAccess[]>(access(subnetId)),
    allowOnSubnet: (
      subnetId: string,
      principalType: SubnetAccess["principalType"],
      principalId: string,
      permissions: SubnetPermission[]
    ) => apiPost<SubnetAccess>(access(subnetId), { principalType, principalId, permissions }),
    revokeOnSubnet: (subnetId: string, id: string) => apiDelete(`${access(subnetId)}/${id}`),

    routeTables: () => apiGet<RouteTable[]>(`${vpc}/route-tables`),
    routes: (tableId: string) => apiGet<Route[]>(routes(tableId)),
    createRoute: (
      tableId: string,
      body: { destinationCidr: string; targetType: RouteTargetType; targetId: string }
    ) => apiPost<Route>(routes(tableId), body),
    deleteRoute: (tableId: string, id: string) => apiDelete(`${routes(tableId)}/${id}`),

    securityGroups: () => apiGet<SecurityGroup[]>(`${vpc}/security-groups`),
    createSecurityGroup: (body: { name: string; description?: string }) =>
      apiPost<SecurityGroup>(`${vpc}/security-groups`, body),
    deleteSecurityGroup: (id: string) => apiDelete(`${vpc}/security-groups/${id}`),
    rules: (groupId: string) => apiGet<SecurityGroupRule[]>(rules(groupId)),
    createRule: (groupId: string, body: SecurityGroupRuleCreate) =>
      apiPost<SecurityGroupRule>(rules(groupId), body),
    deleteRule: (groupId: string, id: string) => apiDelete(`${rules(groupId)}/${id}`),

    /** Null when the VPC has none, which the API answers with 404. */
    internetGateway: async () => {
      try {
        return await apiGet<InternetGateway>(`${vpc}/internet-gateway`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    createInternetGateway: (name: string) =>
      apiPost<InternetGateway>(`${vpc}/internet-gateway`, { name }),
    deleteInternetGateway: () => apiDelete(`${vpc}/internet-gateway`),
    natGateways: () => apiGet<NatGateway[]>(`${vpc}/nat-gateways`),
    createNatGateway: (body: { name: string; subnetId: string; floatingIpId: string }) =>
      apiPost<NatGateway>(`${vpc}/nat-gateways`, body),
    deleteNatGateway: (id: string) => apiDelete(`${vpc}/nat-gateways/${id}`),

    loadBalancers: () => apiGet<LoadBalancer[]>(`${vpc}/load-balancers`),
    createLoadBalancer: (body: {
      name: string;
      subnetId: string;
      scheme: LoadBalancerScheme;
      floatingIpId?: string;
    }) => apiPost<LoadBalancer>(`${vpc}/load-balancers`, body),
    deleteLoadBalancer: (id: string) => apiDelete(balancer(id)),
    listeners: (id: string) => apiGet<LoadBalancerListener[]>(`${balancer(id)}/listeners`),
    createListener: (id: string, body: Omit<LoadBalancerListener, "id">) =>
      apiPost<LoadBalancerListener>(`${balancer(id)}/listeners`, body),
    deleteListener: (id: string, listenerId: string) =>
      apiDelete(`${balancer(id)}/listeners/${listenerId}`),
    targets: (id: string) => apiGet<LoadBalancerTarget[]>(`${balancer(id)}/targets`),
    createTarget: (
      id: string,
      body: { vmId?: string; ipAddress?: string; port: number; weight: number }
    ) => apiPost<LoadBalancerTarget>(`${balancer(id)}/targets`, body),
    deleteTarget: (id: string, targetId: string) =>
      apiDelete(`${balancer(id)}/targets/${targetId}`),
  };
}

export type VpcApi = ReturnType<typeof vpcApi>;

const floatingIpsPath = (tenantId: string, datacenterId: string) =>
  `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/floating-ips`;

export const fetchFloatingIps = (tenantId: string, datacenterId: string) =>
  apiGet<FloatingIp[]>(floatingIpsPath(tenantId, datacenterId));

/** Without an address, the tenant gets the lowest free one of its own. */
export const allocateFloatingIp = (tenantId: string, datacenterId: string, ipAddress?: string) =>
  apiPost<FloatingIp>(floatingIpsPath(tenantId, datacenterId), { ipAddress });

export const fetchPublicAddresses = (tenantId: string, datacenterId: string) =>
  apiGet<PublicAddress[]>(
    `/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/public-addresses`
  );

export const fetchTenantAssignments = (tenantId: string) =>
  apiGet<PublicIpAssignment[]>(`/api/v1/admin/tenants/${tenantId}/public-ip-assignments`);

/** What a system administrator lets a tenant have in its networks. */
export function networkPolicyApi(tenantId: string) {
  const path = `/api/v1/admin/tenants/${tenantId}/network-policy`;
  return {
    get: () => apiGet<NetworkPolicy>(path),
    update: (
      body: Pick<NetworkPolicy, "maxVpcs" | "maxSubnetsPerVpc" | "vpnAllowed" | "outboundAllowed">
    ) => apiPut<NetworkPolicy>(path, body),
  };
}

/** One floating IP. */
export function floatingIpApi(tenantId: string, ip: FloatingIp) {
  const path = `${floatingIpsPath(tenantId, ip.datacenterId)}/${ip.id}`;
  return {
    associate: (vmId: string, privateIp: string) =>
      apiPost<FloatingIp>(`${path}/associate`, { vmId, privateIp }),
    disassociate: () => apiPost<FloatingIp>(`${path}/disassociate`),
    release: () => apiDelete(path),
  };
}

interface PublicIpPoolInput {
  name: string;
  description?: string;
  firstAddress?: string;
  lastAddress?: string;
}

/** What a system administrator sets up in a datacenter so that tenants can have networks. */
export function datacenterNetworkApi(datacenterId: string) {
  const datacenter = `/api/v1/datacenters/${datacenterId}`;
  return {
    fabricNetworks: () => apiGet<FabricNetwork[]>(`${datacenter}/fabric-networks`),
    createFabricNetwork: (body: FabricNetworkCreate) =>
      apiPost<FabricNetwork>(`${datacenter}/fabric-networks`, body),
    /** Creates or adjusts the zone of the network again. */
    provisionFabricNetwork: (id: string) =>
      apiPost<FabricNetwork>(`${datacenter}/fabric-networks/${id}/provision`, {}),
    deleteFabricNetwork: (id: string) => apiDelete(`${datacenter}/fabric-networks/${id}`),

    publicIpPools: () => apiGet<PublicIpPool[]>(`${datacenter}/public-ip-pools`),
    createPublicIpPool: (body: PublicIpPoolInput & { cidr: string }) =>
      apiPost<PublicIpPool>(`${datacenter}/public-ip-pools`, body),
    updatePublicIpPool: (
      id: string,
      { name, description, firstAddress, lastAddress }: PublicIpPoolInput
    ) =>
      apiPut<PublicIpPool>(`${datacenter}/public-ip-pools/${id}`, {
        name,
        description,
        firstAddress,
        lastAddress,
      }),
    deletePublicIpPool: (id: string) => apiDelete(`${datacenter}/public-ip-pools/${id}`),
    assignments: (poolId: string) =>
      apiGet<PublicIpAssignment[]>(`${datacenter}/public-ip-pools/${poolId}/assignments`),
    assignAddresses: (
      poolId: string,
      body: { tenantId: string; firstAddress: string; lastAddress: string }
    ) => apiPost<PublicIpAssignment>(`${datacenter}/public-ip-pools/${poolId}/assignments`, body),
    removeAssignment: (poolId: string, id: string) =>
      apiDelete(`${datacenter}/public-ip-pools/${poolId}/assignments/${id}`),

    edgeNodes: () => apiGet<EdgeNode[]>(`${datacenter}/network-edge-nodes`),
    createEdgeNode: (body: EdgeNodeInput) =>
      apiPost<EdgeNode>(`${datacenter}/network-edge-nodes`, body),
    updateEdgeNode: (id: string, body: EdgeNodeInput) =>
      apiPut<EdgeNode>(`${datacenter}/network-edge-nodes/${id}`, body),
    deactivateEdgeNode: (id: string) =>
      apiPost<EdgeNode>(`${datacenter}/network-edge-nodes/${id}/deactivate`, {}),
    activateEdgeNode: (id: string) =>
      apiPost<EdgeNode>(`${datacenter}/network-edge-nodes/${id}/activate`, {}),
    deleteEdgeNode: (id: string) => apiDelete(`${datacenter}/network-edge-nodes/${id}`),
    edgeNodeLocations: () => apiGet<EdgeNodeLocation[]>(`${datacenter}/edge-node-locations`),
    createManagedEdgeNode: (body: ManagedEdgeNodeInput) =>
      apiPost<EdgeNode>(`${datacenter}/managed-edge-nodes`, body),
    /** Replaces the VM, on another node or storage if one is given. */
    rebuildEdgeNode: (id: string, place: { node?: string; storage?: string } = {}) =>
      apiPost<EdgeNode>(`${datacenter}/network-edge-nodes/${id}/rebuild`, place),
  };
}

export type DatacenterNetworkApi = ReturnType<typeof datacenterNetworkApi>;
