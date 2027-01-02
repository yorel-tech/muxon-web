import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  describeError,
  describePeer,
  describePorts,
  describeRouteTarget,
  edgeFormOf,
  outboundText,
  trafficProblem,
  edgeNodeFromForm,
  edgeNodeState,
  managedEdgeFromForm,
  NEW_MANAGED_EDGE,
  fabricNetworkFromForm,
  parsePort,
  parsePorts,
  ruleFromForm,
  type FabricForm,
  type RuleForm,
} from "@/lib/networking";
import type { EdgeNode, Route, SecurityGroup, SecurityGroupRule, Vpc } from "@/types/networking";

const rule = (part: Partial<SecurityGroupRule>): SecurityGroupRule => ({
  id: "r",
  securityGroupId: "g",
  direction: "INGRESS",
  protocol: "TCP",
  ...part,
});

describe("describeError", () => {
  it("shows the API's own words", () => {
    expect(describeError(new ApiError(409, "API request failed: 409 Conflict - In use"))).toBe(
      "In use"
    );
    expect(describeError(new Error("Failed to fetch"))).toBe("Failed to fetch");
    expect(describeError(null)).toMatch(/went wrong/);
  });
});

describe("ports", () => {
  it("reads one port, a range, or all", () => {
    expect(parsePorts("443")).toEqual({ portRangeMin: 443, portRangeMax: 443 });
    expect(parsePorts("8000 - 8100")).toEqual({ portRangeMin: 8000, portRangeMax: 8100 });
    expect(parsePorts("")).toEqual({ portRangeMin: null, portRangeMax: null });
  });

  it("refuses ports that do not exist", () => {
    for (const wrong of ["0", "70000", "90-80", "http", "80,443"]) {
      expect(parsePorts(wrong)).toBeNull();
    }
    expect(parsePort("65535")).toBe(65535);
    expect(parsePort("65536")).toBeNull();
    expect(parsePort("")).toBeNull();
  });

  it("describes the ports of a rule", () => {
    expect(describePorts(rule({ portRangeMin: 22, portRangeMax: 22 }))).toBe("22");
    expect(describePorts(rule({ portRangeMin: 80, portRangeMax: 90 }))).toBe("80–90");
    expect(describePorts(rule({}))).toBe("All");
    expect(describePorts(rule({ protocol: "ICMP" }))).toBe("—");
  });
});

describe("security group rules", () => {
  const form: RuleForm = {
    direction: "INGRESS",
    protocol: "TCP",
    ports: "443",
    peer: "cidr",
    cidr: "0.0.0.0/0",
    groupId: "left-over",
  };

  it("sends a range or a group, never both", () => {
    expect(ruleFromForm(form)).toEqual({
      direction: "INGRESS",
      protocol: "TCP",
      portRangeMin: 443,
      portRangeMax: 443,
      cidr: "0.0.0.0/0",
    });
    expect(ruleFromForm({ ...form, peer: "group", groupId: "g2" })).not.toHaveProperty("cidr");
  });

  it("leaves out ports that ICMP does not have", () => {
    expect(ruleFromForm({ ...form, protocol: "ICMP" })).toMatchObject({ portRangeMin: null });
  });

  it("explains what is wrong", () => {
    expect(ruleFromForm({ ...form, ports: "x" })).toMatch(/port/);
    expect(ruleFromForm({ ...form, cidr: "10.0.0.1" })).toMatch(/range/);
    expect(ruleFromForm({ ...form, peer: "group", groupId: "" })).toMatch(/security group/);
  });

  it("names the other end", () => {
    const groups = [{ id: "g2", name: "web" }] as SecurityGroup[];
    expect(describePeer(rule({ sourceSecurityGroupId: "g2" }), groups)).toBe("Group web");
    expect(describePeer(rule({ cidr: "0.0.0.0/0" }), groups)).toBe("Anywhere");
    expect(describePeer(rule({ cidr: "10.0.0.0/8" }), groups)).toBe("10.0.0.0/8");
  });
});

describe("describeRouteTarget", () => {
  const known = {
    internetGateway: { id: "igw", vpcId: "v", name: "internet", status: "ACTIVE" },
    natGateways: [],
    vms: [{ id: "vm", name: "router" }],
  };
  const route = (targetType: Route["targetType"], targetId?: string) =>
    describeRouteTarget(
      { id: "r", routeTableId: "t", destinationCidr: "0.0.0.0/0", targetType, targetId },
      known
    );

  it("names the target, also when it is gone", () => {
    expect(route("LOCAL")).toBe("Inside the VPC");
    expect(route("INTERNET_GATEWAY", "igw")).toBe("Internet gateway: internet");
    expect(route("INSTANCE", "vm")).toBe("VM: router");
    expect(route("NAT_GATEWAY", "gone")).toBe("NAT gateway: deleted");
  });
});

describe("provider networks", () => {
  const form: FabricForm = {
    name: "tenants",
    role: "TENANT_OVERLAY",
    mode: "BRIDGE_VLAN",
    zoneId: "zone1",
    zoneType: "vxlan",
    bridge: "vmbr0",
    vlanStart: "100",
    vlanEnd: "199",
    mtu: "",
  };

  it("describes a bridge with VLANs", () => {
    expect(fabricNetworkFromForm(form)).toMatchObject({
      type: "VLAN",
      externalId: "vmbr0",
      config: {
        schemaVersion: 1,
        realizationMode: "BRIDGE_VLAN",
        bridge: "vmbr0",
        vlanPool: { start: 100, end: 199 },
      },
    });
  });

  it("describes an SDN zone and an existing bridge", () => {
    expect(fabricNetworkFromForm({ ...form, mode: "SDN", mtu: "1450" })).toMatchObject({
      type: "VXLAN",
      config: { zoneId: "zone1", underlayBridge: "vmbr0", mtu: 1450 },
    });
    expect(fabricNetworkFromForm({ ...form, mode: "EXISTING", role: "STORAGE" })).toEqual({
      name: "tenants",
      role: "STORAGE",
      type: "BRIDGE",
      externalId: "vmbr0",
    });
  });

  it("lets Muxon create a VXLAN zone", () => {
    const network = fabricNetworkFromForm({ ...form, mode: "MANAGED_ZONE", mtu: "9000" });
    expect(network).toEqual({
      name: "tenants",
      role: "TENANT_OVERLAY",
      type: "VXLAN",
      config: {
        schemaVersion: 1,
        realizationMode: "SDN",
        mtu: 9000,
        zoneType: "vxlan",
        underlayBridge: "vmbr0",
        manageZone: true,
      },
    });
  });

  it("explains what is wrong", () => {
    expect(fabricNetworkFromForm({ ...form, vlanStart: "1" })).toMatch(/VLAN/);
    expect(fabricNetworkFromForm({ ...form, vlanStart: "200" })).toMatch(/VLAN/);
    expect(fabricNetworkFromForm({ ...form, mtu: "9001" })).toMatch(/MTU/);
    expect(fabricNetworkFromForm({ ...form, bridge: " " })).toMatch(/bridge/);
    expect(fabricNetworkFromForm({ ...form, mode: "SDN", zoneId: "" })).toMatch(/zone/);
  });
});

describe("edge nodes", () => {
  const node: EdgeNode = {
    id: "n",
    name: "edge-1",
    host: "10.0.0.20",
    type: "STANDARD",
    status: "ACTIVE",
    capabilities: {
      providerVmId: "900",
      providerNode: "pve1",
      agentIdentity: "edge-1.example.net",
      managementEndpoint: "10.0.0.20:7443",
      publicBridge: "vmbr1",
      attachmentMode: "SDN_VNET",
      maxNics: 16,
      maxSubnets: 14,
      somethingNewer: true,
    },
  };

  it("keeps what the form does not show", () => {
    expect(edgeNodeFromForm(edgeFormOf(node), node)).toEqual({
      name: "edge-1",
      host: "10.0.0.20",
      type: "STANDARD",
      capabilities: { ...node.capabilities, advertisementMode: "ON_LINK" },
    });
  });

  it("sets and clears the network of the public bridge", () => {
    const form = { ...edgeFormOf(node), upstreamNextHop: "192.168.0.1" };
    const saved = edgeNodeFromForm({ ...form, upstreamOnLinkCidr: " 192.168.0.0/24 " }, node);
    expect(saved).toMatchObject({ capabilities: { upstreamOnLinkCidr: "192.168.0.0/24" } });

    const withNetwork = {
      ...node,
      capabilities: { ...node.capabilities, upstreamOnLinkCidr: "192.168.0.0/24" },
    };
    expect(edgeFormOf(withNetwork).upstreamOnLinkCidr).toBe("192.168.0.0/24");
    const cleared = edgeNodeFromForm(
      { ...edgeFormOf(withNetwork), upstreamOnLinkCidr: "" },
      withNetwork
    );
    expect(JSON.stringify(cleared)).not.toContain("upstreamOnLinkCidr");
  });

  it("refuses a network of the public bridge that Core would refuse", () => {
    const form = { ...edgeFormOf(node), upstreamNextHop: "192.168.0.1" };
    for (const wrong of ["192.168.0.0", "0.0.0.0/0", "home"]) {
      expect(edgeNodeFromForm({ ...form, upstreamOnLinkCidr: wrong })).toMatch(/IPv4 range/);
    }
    expect(edgeNodeFromForm({ ...form, upstreamOnLinkCidr: "10.0.0.0/24" })).toMatch(/inside/);
  });

  it("takes an outbound address that Core would take", () => {
    const form = {
      ...edgeFormOf(node),
      upstreamNextHop: "192.168.0.1",
      upstreamOnLinkCidr: "192.168.0.0/24",
    };
    expect(edgeNodeFromForm({ ...form, outboundAddress: " 192.168.0.5 " })).toMatchObject({
      capabilities: { outboundAddress: "192.168.0.5" },
    });
    expect(JSON.stringify(edgeNodeFromForm(form))).not.toContain("outboundAddress");
    expect(edgeNodeFromForm({ ...form, outboundAddress: "lan" })).toMatch(/IPv4 address/);
    expect(edgeNodeFromForm({ ...form, outboundAddress: "192.168.0.1" })).toMatch(/router/);
    expect(edgeNodeFromForm({ ...form, outboundAddress: "192.168.7.5" })).toMatch(/inside/);
    expect(
      edgeNodeFromForm({
        ...form,
        advertisementMode: "STATIC_ROUTE",
        outboundAddress: "203.0.113.5",
      })
    ).toMatchObject({ capabilities: { outboundAddress: "203.0.113.5" } });
  });

  it("explains what is wrong", () => {
    const form = edgeFormOf(node);
    expect(edgeNodeFromForm(edgeFormOf())).toMatch(/Fill in/);
    expect(edgeNodeFromForm({ ...form, managementEndpoint: "10.0.0.20" })).toMatch(/port/);
    expect(edgeNodeFromForm({ ...form, maxNics: "0" })).toMatch(/limits/);
    expect(edgeNodeFromForm({ ...form, advertisementMode: "STATIC_ROUTE" })).toMatch(/router/);
    expect(edgeNodeFromForm({ ...form, upstreamNextHop: "router" })).toMatch(/IPv4/);
  });
});

describe("edge nodes that Muxon creates", () => {
  const form = {
    ...NEW_MANAGED_EDGE,
    node: "pve1",
    storage: "local-lvm",
    managementBridge: "vmbr0",
    managementAddress: " 192.168.1.5/23 ",
    managementGateway: "192.168.0.1",
    publicBridge: "vmbr0",
  };
  const node: EdgeNode = {
    id: "n",
    name: "edge-1",
    host: "192.168.1.5",
    type: "STANDARD",
    status: "INACTIVE",
    managed: true,
    capabilities: { publicBridge: "vmbr0" },
    deployment: { state: "READY", node: "pve1", storage: "local-lvm" },
  };

  it("sends what the user chose", () => {
    expect(
      managedEdgeFromForm({ ...form, publicVlan: "20", dnsServers: "9.9.9.9, 1.1.1.1" })
    ).toMatchObject({
      managementAddress: "192.168.1.5/23",
      publicVlan: 20,
      managementVlan: undefined,
      dnsServers: ["9.9.9.9", "1.1.1.1"],
      cpus: 1,
      memoryMb: 512,
    });
  });

  it.each([
    [{ name: " " }, /name/],
    [{ storage: "" }, /storage/],
    [{ publicVlan: "5000" }, /VLAN/],
    [{ managementVlan: "x" }, /VLAN/],
    [{ managementAddress: "192.168.1.5" }, /prefix/],
    [{ managementAddress: "192.168.0.0/23" }, /prefix/],
    [{ managementAddress: "192.168.1.255/23" }, /prefix/],
    [{ managementGateway: "192.168.2.1" }, /same network/],
    [{ managementGateway: "192.168.1.5" }, /another address/],
    [{ dnsServers: "dns.example.net" }, /DNS/],
    [{ memoryMb: "100" }, /384/],
    [{ advertisementMode: "STATIC_ROUTE" as const }, /router/],
  ])("refuses %j", (change, reason) => {
    expect(managedEdgeFromForm({ ...form, ...change })).toMatch(reason);
  });

  it("changes only the name and the connection of its VM", () => {
    expect(
      edgeNodeFromForm({ ...edgeFormOf(node), name: "west", upstreamNextHop: "192.168.0.1" }, node)
    ).toMatchObject({
      name: "west",
      host: "192.168.1.5",
      capabilities: { publicBridge: "vmbr0", upstreamNextHop: "192.168.0.1" },
    });
    expect(edgeNodeFromForm({ ...edgeFormOf(node), name: "" }, node)).toMatch(/name/);
  });

  it("knows what is going on", () => {
    const deployment = (state: "UPDATING" | "ERROR") => ({ ...node.deployment!, state });
    expect(edgeNodeState(node)).toMatchObject({ label: "Waiting for the agent", waiting: true });
    expect(edgeNodeState({ ...node, status: "ACTIVE" })).toMatchObject({ waiting: false });
    expect(
      edgeNodeState({ ...node, status: "ACTIVE", deployment: deployment("UPDATING") })
    ).toMatchObject({ label: "Updating", busy: true, waiting: true });
    expect(edgeNodeState({ ...node, deployment: deployment("ERROR") })).toMatchObject({
      status: "ERROR",
      waiting: false,
    });
    expect(edgeNodeState({ ...node, deactivated: true })).toMatchObject({
      label: "Deactivated",
      waiting: false,
    });
  });
});

describe("traffic of a VPC", () => {
  const vpc: Vpc = { id: "v", name: "production", cidr: "10.0.0.0/16", status: "ACTIVE" };

  it("says whether VMs reach external networks", () => {
    expect(outboundText(vpc)).toMatch(/only through a gateway/);
    expect(outboundText({ ...vpc, outboundAccess: true, outboundStatus: "PENDING" })).toMatch(
      /soon/
    );
    expect(outboundText({ ...vpc, outboundAccess: true, outboundStatus: "ACTIVE" })).toBe(
      "VMs can reach them"
    );
  });

  it("explains a problem without naming infrastructure", () => {
    expect(trafficProblem(vpc)).toBeNull();
    for (const edgeProblem of ["NO_EDGE_NODE", "EDGE_NODE_FULL", "NO_OUTBOUND_ADDRESS"] as const) {
      const text = trafficProblem({ ...vpc, edgeProblem });
      expect(text).toMatch(/Ask your administrator/);
      expect(text).not.toMatch(/edge|node|card/i);
    }
  });
});
