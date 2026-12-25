import { describe, expect, it } from "vitest";
import { nicError, nicPayload, type NicForm, type SubnetChoice } from "@/lib/vm-nics";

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
  it("takes prefix, gateway and DNS of a fixed address from the subnet", () => {
    expect(nicPayload(nic, [subnet])).toEqual({
      isPrimary: true,
      subnetId: "s1",
      securityGroupIds: ["g1"],
      ip_allocation: "static",
      ip_address: "10.0.1.20",
      prefix: 24,
      gateway: "10.0.1.1",
      dns_servers: ["1.1.1.1"],
    });
  });

  it("sends no address for DHCP", () => {
    expect(nicPayload({ ...nic, ip_allocation: "dhcp" }, [subnet])).toEqual({
      isPrimary: true,
      subnetId: "s1",
      securityGroupIds: ["g1"],
      ip_allocation: "dhcp",
    });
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
