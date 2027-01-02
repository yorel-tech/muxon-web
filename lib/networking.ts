import type {
  EdgeNode,
  EdgeNodeInput,
  FabricNetworkCreate,
  InternetGateway,
  ManagedEdgeNodeInput,
  NatGateway,
  OutboundBlock,
  Route,
  SecurityGroup,
  SecurityGroupRule,
  SecurityGroupRuleCreate,
  Vpc,
} from "@/types/networking";
import { parseCidr, parseIpv4 } from "@/lib/cidr";

/** The API's own words, without the HTTP status and code that `ApiError` puts before them. */
export function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const text = message
    .replace(/^API request failed: \d{3}[^-]*(- )?/, "")
    .replace(/^[A-Z][A-Z_]+: /, "");
  return text || message || "Something went wrong. Try again.";
}

/** Whole port or port range, such as "443" or "8000-8100". An empty text means every port. */
export function parsePorts(
  text: string
): { portRangeMin: number | null; portRangeMax: number | null } | null {
  if (!text.trim()) return { portRangeMin: null, portRangeMax: null };
  const match = /^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/.exec(text.trim());
  if (!match) return null;
  const min = Number(match[1]);
  const max = Number(match[2] ?? match[1]);
  return min >= 1 && max <= 65535 && min <= max ? { portRangeMin: min, portRangeMax: max } : null;
}

export function parsePort(text: string): number | null {
  const port = /^\d{1,5}$/.test(text.trim()) ? Number(text) : 0;
  return port >= 1 && port <= 65535 ? port : null;
}

export function describePorts(
  rule: Pick<SecurityGroupRule, "protocol" | "portRangeMin" | "portRangeMax">
): string {
  if (rule.protocol === "ICMP" || rule.protocol === "ALL") return "—";
  if (rule.portRangeMin == null) return "All";
  return rule.portRangeMax == null || rule.portRangeMax === rule.portRangeMin
    ? String(rule.portRangeMin)
    : `${rule.portRangeMin}–${rule.portRangeMax}`;
}

/** The other end of the traffic a rule allows. */
export function describePeer(rule: SecurityGroupRule, groups: SecurityGroup[]): string {
  if (rule.sourceSecurityGroupId) {
    const group = groups.find((candidate) => candidate.id === rule.sourceSecurityGroupId);
    return `Group ${group?.name ?? rule.sourceSecurityGroupId}`;
  }
  return !rule.cidr || rule.cidr === "0.0.0.0/0" ? "Anywhere" : rule.cidr;
}

/** What the user typed in the form for a new rule. */
export interface RuleForm {
  direction: SecurityGroupRule["direction"];
  protocol: SecurityGroupRule["protocol"];
  ports: string;
  peer: "cidr" | "group";
  cidr: string;
  groupId: string;
}

/** The rule to create, or a text that says what is wrong. */
export function ruleFromForm(form: RuleForm): SecurityGroupRuleCreate | string {
  const hasPorts = form.protocol === "TCP" || form.protocol === "UDP";
  const ports = parsePorts(hasPorts ? form.ports : "");
  if (!ports) return "Enter a port such as 443, or a range such as 8000-8100.";
  if (form.peer === "group") {
    if (!form.groupId) return "Select a security group.";
    return {
      direction: form.direction,
      protocol: form.protocol,
      ...ports,
      sourceSecurityGroupId: form.groupId,
    };
  }
  if (!parseCidr(form.cidr)) return "Enter an IPv4 range such as 10.0.0.0/8, or 0.0.0.0/0 for all.";
  return {
    direction: form.direction,
    protocol: form.protocol,
    ...ports,
    cidr: form.cidr.trim(),
  };
}

/** Where a route sends its traffic. */
export function describeRouteTarget(
  route: Route,
  known: {
    internetGateway: InternetGateway | null;
    natGateways: NatGateway[];
    vms: { id: string; name: string }[];
  }
): string {
  const name = <T extends { id: string; name: string }>(items: T[]) =>
    items.find((item) => item.id === route.targetId)?.name ?? "deleted";
  switch (route.targetType) {
    case "LOCAL":
      return "Inside the VPC";
    case "INTERNET_GATEWAY":
      return `Internet gateway: ${name(known.internetGateway ? [known.internetGateway] : [])}`;
    case "NAT_GATEWAY":
      return `NAT gateway: ${name(known.natGateways)}`;
    case "INSTANCE":
      return `VM: ${name(known.vms)}`;
    default:
      return "VPC peering";
  }
}

/** What the user typed in the form for a provider network. */
export interface FabricForm {
  name: string;
  role: FabricNetworkCreate["role"];
  /** MANAGED_ZONE is a VXLAN zone that Muxon creates. */
  mode: "MANAGED_ZONE" | "SDN" | "BRIDGE_VLAN" | "EXISTING";
  zoneId: string;
  zoneType: "vlan" | "vxlan" | "simple";
  bridge: string;
  vlanStart: string;
  vlanEnd: string;
  mtu: string;
}

/** The provider network to create, or a text that says what is wrong. */
export function fabricNetworkFromForm(form: FabricForm): FabricNetworkCreate | string {
  const name = form.name.trim();
  const bridge = form.bridge.trim();
  if (!name) return "Enter a name.";
  if (!bridge) return "Enter the bridge or network on the hypervisor.";
  if (form.mode === "EXISTING") {
    return { name, role: form.role, type: "BRIDGE", externalId: bridge };
  }
  const mtu = form.mtu.trim() ? Number(form.mtu) : undefined;
  if (mtu !== undefined && !(Number.isInteger(mtu) && mtu >= 576 && mtu <= 9000)) {
    return "The MTU must be a number from 576 to 9000.";
  }
  const common = {
    schemaVersion: 1,
    realizationMode: form.mode === "MANAGED_ZONE" ? "SDN" : form.mode,
    ...(mtu ? { mtu } : {}),
  };
  if (form.mode === "MANAGED_ZONE") {
    return {
      name,
      role: form.role,
      type: "VXLAN",
      config: { ...common, zoneType: "vxlan", underlayBridge: bridge, manageZone: true },
    };
  }
  if (form.mode === "SDN") {
    const zoneId = form.zoneId.trim();
    if (!zoneId) return "Enter the ID of the Proxmox SDN zone.";
    return {
      name,
      role: form.role,
      type: form.zoneType === "vxlan" ? "VXLAN" : "VLAN",
      externalId: zoneId,
      config: { ...common, zoneId, zoneType: form.zoneType, underlayBridge: bridge },
    };
  }
  const [start, end] = [Number(form.vlanStart), Number(form.vlanEnd)];
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 2 ||
    end > 4094 ||
    start > end
  ) {
    return "The VLAN range must be inside 2 to 4094.";
  }
  return {
    name,
    role: form.role,
    type: "VLAN",
    externalId: bridge,
    config: { ...common, bridge, vlanPool: { start, end } },
  };
}

/** What the user typed in the form for an edge node. */
export interface EdgeForm {
  name: string;
  host: string;
  providerNode: string;
  providerVmId: string;
  agentIdentity: string;
  managementEndpoint: string;
  publicBridge: string;
  attachmentMode: string;
  maxNics: string;
  maxSubnets: string;
  /** How the public addresses reach the node: in its own network, or routed to it. */
  advertisementMode: "ON_LINK" | "STATIC_ROUTE";
  /** The router in front, which a routed setup needs. */
  upstreamNextHop: string;
  /** The network of the public bridge, whose machines the node answers without the router. */
  upstreamOnLinkCidr: string;
  /** The address that isolated VPCs share to reach external networks. */
  outboundAddress: string;
}

export function edgeFormOf(node?: EdgeNode): EdgeForm {
  const text = (key: string, fallback = "") => String(node?.capabilities?.[key] ?? fallback);
  return {
    name: node?.name ?? "",
    host: node?.host ?? "",
    providerNode: text("providerNode"),
    providerVmId: text("providerVmId"),
    agentIdentity: text("agentIdentity"),
    managementEndpoint: text("managementEndpoint"),
    publicBridge: text("publicBridge"),
    attachmentMode: text("attachmentMode", "SDN_VNET"),
    maxNics: text("maxNics", "16"),
    maxSubnets: text("maxSubnets", "14"),
    advertisementMode:
      node?.capabilities?.advertisementMode === "STATIC_ROUTE" ? "STATIC_ROUTE" : "ON_LINK",
    upstreamNextHop: text("upstreamNextHop"),
    upstreamOnLinkCidr: text("upstreamOnLinkCidr"),
    outboundAddress: text("outboundAddress"),
  };
}

/** How an edge node is connected to the public network. */
type Uplink = Pick<
  EdgeForm,
  "advertisementMode" | "upstreamNextHop" | "upstreamOnLinkCidr" | "outboundAddress"
>;

function uplinkProblem(uplink: Uplink): string | null {
  const { advertisementMode, upstreamNextHop, upstreamOnLinkCidr, outboundAddress } = uplink;
  if (!upstreamNextHop && advertisementMode === "STATIC_ROUTE") {
    return "Routed public addresses need the address of the upstream router.";
  }
  if (upstreamNextHop && parseIpv4(upstreamNextHop) === null) {
    return "The upstream router must be an IPv4 address.";
  }
  if (upstreamOnLinkCidr) {
    const onLink = parseCidr(upstreamOnLinkCidr);
    if (!onLink || onLink.prefix === 0) {
      return "The network of the public bridge must be an IPv4 range, such as 192.168.0.0/24.";
    }
    const hop = parseIpv4(upstreamNextHop);
    if (hop !== null && (hop < onLink.first || hop > onLink.last)) {
      return "The upstream router must be inside the network of the public bridge.";
    }
  }
  if (outboundAddress) {
    const address = parseIpv4(outboundAddress);
    if (address === null) return "The outbound address must be an IPv4 address.";
    if (outboundAddress === upstreamNextHop) {
      return "The outbound address must not be the address of the upstream router.";
    }
    const onLink = parseCidr(upstreamOnLinkCidr);
    if (
      advertisementMode === "ON_LINK" &&
      onLink &&
      (address < onLink.first || address > onLink.last)
    ) {
      return "The outbound address must be inside the network of the public bridge.";
    }
  }
  return null;
}

/** Undefined leaves the key out of the request. */
const uplinkOf = (uplink: Uplink) => ({
  advertisementMode: uplink.advertisementMode,
  upstreamNextHop: uplink.upstreamNextHop || undefined,
  upstreamOnLinkCidr: uplink.upstreamOnLinkCidr || undefined,
  outboundAddress: uplink.outboundAddress || undefined,
});

const trimmed = <T extends object>(form: T): T =>
  Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])) as T;

/** The edge node to save, or a text that says what is wrong. Settings the form does not show stay. */
export function edgeNodeFromForm(form: EdgeForm, node?: EdgeNode): EdgeNodeInput | string {
  const { maxNics, maxSubnets, ...texts } = trimmed(form);
  const { upstreamNextHop, upstreamOnLinkCidr, outboundAddress, ...needed } = texts;
  const type = node?.type ?? "STANDARD";
  if (node?.managed) {
    // Its form has only these, because Muxon chose the others.
    if (!texts.name) return "Enter a name.";
    return (
      uplinkProblem(texts) ?? {
        name: texts.name,
        host: node.host,
        type,
        capabilities: { ...node.capabilities, ...uplinkOf(texts) },
      }
    );
  }
  if (Object.values(needed).some((value) => !value))
    return "Fill in all fields that are not optional.";
  if (!/^[^\s:/]+:\d{1,5}$/.test(texts.managementEndpoint)) {
    return "The agent address must be a host and port, such as 10.0.0.20:7443.";
  }
  const [nics, subnets] = [Number(maxNics), Number(maxSubnets)];
  if (!(Number.isInteger(nics) && nics > 0 && Number.isInteger(subnets) && subnets > 0)) {
    return "The limits must be whole numbers above 0.";
  }
  const problem = uplinkProblem(texts);
  if (problem) return problem;
  const { name, host, ...capabilities } = needed;
  return {
    name,
    host,
    type,
    capabilities: {
      ...node?.capabilities,
      ...capabilities,
      ...uplinkOf(texts),
      maxNics: nics,
      maxSubnets: subnets,
    },
  };
}

/** What the user typed in the form for an edge node that Muxon creates. */
export interface ManagedEdgeForm extends Uplink {
  name: string;
  node: string;
  storage: string;
  managementBridge: string;
  managementVlan: string;
  managementAddress: string;
  managementGateway: string;
  publicBridge: string;
  publicVlan: string;
  dnsServers: string;
  cpus: string;
  memoryMb: string;
}

export const NEW_MANAGED_EDGE: ManagedEdgeForm = {
  name: "edge-1",
  node: "",
  storage: "",
  managementBridge: "",
  managementVlan: "",
  managementAddress: "",
  managementGateway: "",
  publicBridge: "",
  publicVlan: "",
  dnsServers: "",
  cpus: "1",
  memoryMb: "512",
  advertisementMode: "ON_LINK",
  upstreamNextHop: "",
  upstreamOnLinkCidr: "",
  outboundAddress: "",
};

/** The edge node to create, or a text that says what is wrong. */
export function managedEdgeFromForm(form: ManagedEdgeForm): ManagedEdgeNodeInput | string {
  const texts = trimmed(form);
  const { name, node, storage, managementBridge, publicBridge, managementAddress } = texts;
  if (!name) return "Enter a name.";
  if (!node || !storage || !managementBridge || !publicBridge) {
    return "Choose a node, a storage and both bridges.";
  }
  const vlans = [texts.managementVlan, texts.publicVlan].map((vlan) =>
    vlan ? Number(vlan) : undefined
  );
  if (
    vlans.some((vlan) => vlan !== undefined && !(Number.isInteger(vlan) && vlan > 0 && vlan < 4095))
  )
    return "A VLAN is a number from 1 to 4094.";
  const [address, prefix] = managementAddress.split("/");
  const own = parseIpv4(address);
  const network = own === null ? null : networkOf(own, Number(prefix));
  if (own === null || !network || own === network.first || own === network.last) {
    return "The address of the edge VM needs its prefix, such as 192.168.1.5/24.";
  }
  const gateway = parseIpv4(texts.managementGateway);
  if (gateway === null || gateway === own || gateway < network.first || gateway > network.last) {
    return "The gateway must be another address in the same network.";
  }
  const dnsServers = texts.dnsServers.split(/[\s,]+/).filter(Boolean);
  if (dnsServers.length > 3 || dnsServers.some((server) => parseIpv4(server) === null)) {
    return "Enter up to three DNS servers as IPv4 addresses.";
  }
  const [cpus, memoryMb] = [Number(texts.cpus), Number(texts.memoryMb)];
  if (!(Number.isInteger(cpus) && cpus > 0 && Number.isInteger(memoryMb) && memoryMb >= 384)) {
    return "The edge VM needs at least 1 CPU and 384 MB of memory.";
  }
  return (
    uplinkProblem(texts) ?? {
      name,
      node,
      storage,
      managementBridge,
      managementVlan: vlans[0],
      managementAddress,
      managementGateway: texts.managementGateway,
      publicBridge,
      publicVlan: vlans[1],
      dnsServers,
      cpus,
      memoryMb,
      ...uplinkOf(texts),
    }
  );
}

function networkOf(address: number, prefix: number): { first: number; last: number } | null {
  if (!Number.isInteger(prefix) || prefix < 8 || prefix > 30) return null;
  const size = 2 ** (32 - prefix);
  const first = address - (address % size);
  return { first, last: first + size - 1 };
}

const EDGE_WORK = { CREATING: "Creating", UPDATING: "Updating", DELETING: "Deleting" } as const;

/** What an edge node does now, and whether that changes by itself. */
export function edgeNodeState(node: EdgeNode): {
  status: string;
  label?: string;
  busy: boolean;
  waiting: boolean;
} {
  const state = node.deployment?.state;
  if (state && state in EDGE_WORK) {
    const label = EDGE_WORK[state as keyof typeof EDGE_WORK];
    return { status: state, label, busy: true, waiting: true };
  }
  if (node.deactivated)
    return { status: "INACTIVE", label: "Deactivated", busy: false, waiting: false };
  if (state === "ERROR" && node.status !== "ACTIVE") {
    return { status: "ERROR", busy: false, waiting: false };
  }
  return {
    status: node.status,
    label: node.status === "INACTIVE" ? "Waiting for the agent" : undefined,
    busy: false,
    waiting: node.status === "INACTIVE",
  };
}

/** Why the switch for outbound access is off and cannot be changed. */
export const OUTBOUND_BLOCKS: Record<OutboundBlock, string> = {
  FORBIDDEN: "Your administrator does not allow this for your tenant.",
  NO_OUTBOUND_ADDRESS:
    "This is not set up in the datacenter of this VPC yet. Ask your administrator.",
};

/** What the page of a VPC says about connections to external networks. */
export function outboundText(vpc: Vpc): string {
  if (!vpc.outboundAccess) return "VMs reach them only through a gateway";
  return vpc.outboundStatus === "ACTIVE"
    ? "VMs can reach them"
    : "VMs can reach them soon, this is being set up";
}

/** What does not work in a VPC and who can help, without naming infrastructure. */
export function trafficProblem(vpc: Vpc): string | null {
  switch (vpc.edgeProblem) {
    case "NO_EDGE_NODE":
      return "Traffic between the subnets of this VPC and with external networks is not available yet. Ask your administrator to set it up.";
    case "EDGE_NODE_FULL":
      return "Traffic between some subnets of this VPC is not available, because there is no room for more networks. Ask your administrator to make room.";
    case "NO_OUTBOUND_ADDRESS":
      return "VMs cannot reach external networks yet, because this is not set up in the datacenter. Ask your administrator.";
    default:
      return null;
  }
}
