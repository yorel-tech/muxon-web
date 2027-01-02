/** Networking resources as the API returns them. Names follow the API. */

export type OutboundBlock = "FORBIDDEN" | "NO_OUTBOUND_ADDRESS";

export interface Vpc {
  id: string;
  name: string;
  cidr: string;
  description?: string | null;
  status: "ACTIVE" | "DELETING";
  /** VMs can open connections to external networks, and nobody outside can reach them. */
  outboundAccess?: boolean;
  outboundStatus?: "OFF" | "PENDING" | "ACTIVE";
  /** Why outbound access cannot be turned on. Only known for a single VPC. */
  outboundBlockedBy?: OutboundBlock | null;
  /** Why a part of the traffic does not work. */
  edgeProblem?: "NO_EDGE_NODE" | "EDGE_NODE_FULL" | "NO_OUTBOUND_ADDRESS" | null;
  createdAt?: string;
}

export interface Subnet {
  id: string;
  vpcId: string;
  datacenterId: string;
  name: string;
  cidr: string;
  gatewayIp?: string | null;
  dnsServers?: string[] | null;
  public?: boolean;
  status: "PENDING" | "ACTIVE" | "ERROR" | "DELETING";
  createdAt?: string;
}

export interface SubnetCreate {
  name: string;
  cidr: string;
  datacenterId: string;
  gatewayIp?: string;
  dnsServers?: string[];
  public: boolean;
}

export type SubnetPermission = "ATTACH" | "VIEW" | "MANAGE";

/** Who may use a subnet. A `ROLE` whose ID is the tenant's stands for every stack in the tenant. */
export interface SubnetAccess {
  id: string;
  subnetId: string;
  principalType: "USER" | "STACK" | "ROLE";
  principalId: string;
  permissions: SubnetPermission[];
}

export interface RouteTable {
  id: string;
  vpcId: string;
  name: string;
  isMain: boolean;
}

export type RouteTargetType =
  "INTERNET_GATEWAY" | "NAT_GATEWAY" | "LOCAL" | "VPC_PEERING" | "INSTANCE";

export interface Route {
  id: string;
  routeTableId: string;
  destinationCidr: string;
  targetType: RouteTargetType;
  targetId?: string | null;
}

export interface SecurityGroup {
  id: string;
  vpcId: string;
  name: string;
  description?: string | null;
  createdAt?: string;
}

export type RuleDirection = "INGRESS" | "EGRESS";
export type RuleProtocol = "TCP" | "UDP" | "ICMP" | "ALL";

export interface SecurityGroupRule {
  id: string;
  securityGroupId: string;
  direction: RuleDirection;
  protocol: RuleProtocol;
  portRangeMin?: number | null;
  portRangeMax?: number | null;
  cidr?: string | null;
  sourceSecurityGroupId?: string | null;
}

export type SecurityGroupRuleCreate = Omit<SecurityGroupRule, "id" | "securityGroupId">;

export interface InternetGateway {
  id: string;
  vpcId: string;
  name: string;
  status: string;
}

export interface NatGateway {
  id: string;
  vpcId: string;
  subnetId: string;
  name: string;
  floatingIpId?: string | null;
  status: string;
}

export interface FloatingIp {
  id: string;
  datacenterId: string;
  ipAddress: string;
  status: "AVAILABLE" | "ASSOCIATED" | "RELEASING";
  associatedVmId?: string | null;
  associatedPrivateIp?: string | null;
  createdAt?: string;
}

export type LoadBalancerScheme = "INTERNAL" | "INTERNET_FACING";

export interface LoadBalancer {
  id: string;
  vpcId: string;
  subnetId: string;
  name: string;
  scheme: LoadBalancerScheme;
  floatingIpId?: string | null;
  status: string;
}

export interface LoadBalancerListener {
  id: string;
  protocol: "TCP" | "UDP";
  port: number;
  targetPort: number;
}

export interface LoadBalancerTarget {
  id: string;
  vmId?: string | null;
  ipAddress?: string | null;
  port: number;
  weight: number;
  status: "HEALTHY" | "UNHEALTHY";
}

/** A network of the hypervisor that tenant subnets, or the platform itself, run on. */
export interface FabricNetwork {
  id: string;
  name: string;
  type: "BRIDGE" | "VLAN" | "VXLAN" | "OVS" | "UNDERLAY";
  role: "TENANT_OVERLAY" | "STORAGE" | "MANAGEMENT" | "LIVE_MIGRATION";
  externalId?: string | null;
  vlanId?: number | null;
  status: "ACTIVE" | "INACTIVE";
  /** What Muxon does with the zone of this network. */
  state?: "CREATING" | "READY" | "ERROR" | "DELETING";
  lastError?: string | null;
  manageZone?: boolean;
  mtu?: number | null;
  peers?: { node: string; address: string }[];
}

export interface FabricNetworkCreate {
  name: string;
  type: FabricNetwork["type"];
  role: FabricNetwork["role"];
  externalId?: string;
  vlanId?: number;
  config?: Record<string, unknown>;
}

export interface PublicIpPool {
  id: string;
  datacenterId: string;
  name: string;
  cidr: string;
  /** Limits inside the range. Without them, all usable addresses are given out. */
  firstAddress?: string | null;
  lastAddress?: string | null;
  description?: string | null;
  totalIps: number;
  allocatedIps: number;
  status: string;
}

/** Addresses of a pool that only one tenant may use. */
export interface PublicIpAssignment {
  id: string;
  poolId: string;
  datacenterId: string;
  tenantId: string;
  tenantName: string;
  firstAddress: string;
  lastAddress: string;
}

/** One address that is assigned to a tenant. The network itself needs the reserved ones. */
export interface PublicAddress {
  assignmentId: string;
  ipAddress: string;
  state: "FREE" | "ALLOCATED" | "RESERVED";
  floatingIpId?: string | null;
  vmId?: string | null;
  usedBy?: "VM" | "NAT_GATEWAY" | "LOAD_BALANCER" | "VPN_TUNNEL" | null;
}

export interface NetworkPolicy {
  maxVpcs: number;
  maxSubnetsPerVpc: number;
  vpnAllowed: boolean;
  outboundAllowed: boolean;
  usage: { vpcs: number; subnetsInLargestVpc: number; floatingIps: number };
}

export interface EdgeNode {
  id: string;
  name: string;
  host: string;
  type: "STANDARD" | "HA_PRIMARY" | "HA_SECONDARY";
  status: "ACTIVE" | "MAINTENANCE" | "INACTIVE";
  capabilities?: Record<string, unknown> | null;
  /** Muxon created its VM. */
  managed?: boolean;
  deployment?: EdgeNodeDeployment | null;
  networkCardsUsed?: number;
  networkCardsMax?: number | null;
  vpcCount?: number;
  deactivated?: boolean;
  lastSeenAt?: string | null;
  certificateExpiresAt?: string | null;
}

/** The VM of a managed edge node. */
export interface EdgeNodeDeployment {
  state: "CREATING" | "READY" | "UPDATING" | "DELETING" | "ERROR";
  node: string;
  storage: string;
  vmId?: number | null;
  imageVersion?: string | null;
  updateAvailable?: boolean;
  lastError?: string | null;
}

/** A node of the cluster, on which an edge VM can be created. */
export interface EdgeNodeLocation {
  name: string;
  online: boolean;
  bridges: string[];
  storages: string[];
  problem?: string | null;
}

export interface ManagedEdgeNodeInput {
  name: string;
  node: string;
  storage: string;
  managementBridge: string;
  managementVlan?: number;
  managementAddress: string;
  managementGateway: string;
  publicBridge: string;
  publicVlan?: number;
  dnsServers: string[];
  cpus: number;
  memoryMb: number;
  advertisementMode: "ON_LINK" | "STATIC_ROUTE";
  upstreamNextHop?: string;
  upstreamOnLinkCidr?: string;
  outboundAddress?: string;
}

export interface EdgeNodeInput {
  name: string;
  host: string;
  type: EdgeNode["type"];
  capabilities: Record<string, unknown>;
}

/** A datacenter the tenant has access to. */
export interface TenantDatacenter {
  grantId: string;
  id: string;
  name: string;
}
