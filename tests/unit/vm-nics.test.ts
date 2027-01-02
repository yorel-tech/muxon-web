import { describe, expect, it } from "vitest";
import {
  ipAllocations,
  needsAddressByHand,
  nicError,
  nicPayload,
  type NicForm,
  type SubnetChoice,
} from "@/lib/vm-nics";

const subnet: SubnetChoice = {
  id: "s1",
  vpcId: "v1",
  vpcName: "production",
  datacenterId: "dc",
  name: "web",
  cidr: "10.0.1.0/24",
  gatewayIp: "10.0.1.1",
  dnsServers: ["1.1.1.1"],
  status: "ACTIVE",
  securityGroups: [],
};
const nic: NicForm = {
  isPrimary: true,
  subnetId: "s1",
  securityGroupIds: ["g1"],
  ip_allocation: "static",
  ip_address: " 10.0.1.20 ",
};

describe("network cards of a new VM", () => {
  it("sends a fixed address and leaves prefix, gateway and DNS to the subnet", () => {
    expect(nicPayload(nic, [subnet])).toEqual({
      isPrimary: true,
      subnetId: "s1",
      securityGroupIds: ["g1"],
      ip_allocation: "static",
      ip_address: "10.0.1.20",
    });
  });

  it("sends no address for an automatic one", () => {
    expect(nicPayload({ ...nic, ip_allocation: "pool" }, [subnet])).toEqual({
      isPrimary: true,
      subnetId: "s1",
      securityGroupIds: ["g1"],
      ip_allocation: "pool",
    });
  });

  it("offers only what works for the card", () => {
    expect(ipAllocations(true).map(({ label }) => label)).toEqual(["Automatic", "Static"]);
    expect(ipAllocations(false).map(({ label }) => label)).toEqual(["DHCP", "Static"]);
  });

  it("knows when a system from an ISO needs its address by hand", () => {
    const dhcp: NicForm = { isPrimary: true, ip_allocation: "dhcp" };
    expect(needsAddressByHand([dhcp, nic], true)).toBe(true);
    expect(needsAddressByHand([dhcp, nic], false)).toBe(false);
    expect(needsAddressByHand([dhcp], true)).toBe(false);
  });

  it("needs a prefix for a fixed address without a subnet", () => {
    const fixed: NicForm = {
      isPrimary: true,
      network: "vmbr0",
      ip_allocation: "static",
      ip_address: " 192.168.1.20",
      prefix: "24",
      gateway: " ",
    };
    expect(nicError(fixed, [])).toBeNull();
    expect(nicPayload(fixed, [])).toEqual({
      isPrimary: true,
      network: "vmbr0",
      ip_allocation: "static",
      ip_address: "192.168.1.20",
      prefix: 24,
    });
    expect(nicError({ ...fixed, prefix: "" }, [])).toMatch(/prefix/);
    expect(nicError({ ...fixed, prefix: "33" }, [])).toMatch(/prefix/);
    expect(nicError({ ...fixed, ip_address: "web" }, [])).toMatch(/IPv4/);
    expect(nicError({ ...fixed, gateway: "web" }, [])).toMatch(/gateway/);
  });

  it("sends the network name for a card without a subnet, and no subnet fields", () => {
    const other: NicForm = { isPrimary: true, network: "vmbr0", ip_allocation: "dhcp" };
    expect(nicError(other, [])).toBeNull();
    expect(nicPayload(other, [subnet])).toEqual({
      isPrimary: true,
      network: "vmbr0",
      ip_allocation: "dhcp",
    });
  });

  it("refuses addresses that cannot work", () => {
    expect(nicError(nic, [subnet])).toBeNull();
    expect(nicError({ ...nic, ip_address: "10.0.2.20" }, [subnet])).toMatch(/inside/);
    expect(nicError({ ...nic, ip_address: null }, [subnet])).toMatch(/inside/);
    expect(nicError({ ...nic, ip_address: "10.0.1.1" }, [subnet])).toMatch(/gateway/);
    expect(nicError(nic, [])).toMatch(/Select a network again/);
  });
});
