import { isHostIn, parseCidr } from "@/lib/cidr";
import type { SecurityGroup, Subnet } from "@/types/networking";

/** A subnet that VMs in one datacenter can use, with what belongs to its VPC. */
export interface SubnetChoice extends Subnet {
  vpcName: string;
  securityGroups: SecurityGroup[];
}

/** A network card in the form for a new VM. */
export interface NicForm {
  isPrimary: boolean;
  subnetId?: string;
  securityGroupIds?: string[];
  /** A network of the hypervisor, for a card without a subnet. */
  network?: string;
  ip_allocation: "dhcp" | "static" | "pool";
  ip_address?: string | null;
}

/** What is wrong with a card's address. An address outside a subnet is up to the hypervisor. */
export function nicError(nic: NicForm, subnets: SubnetChoice[]): string | null {
  if (!nic.subnetId) return null;
  const subnet = subnets.find((candidate) => candidate.id === nic.subnetId);
  if (!subnet) return "Select a network again: the subnet is not available in this datacenter.";
  if (nic.ip_allocation !== "static") return null;
  const address = nic.ip_address?.trim() ?? "";
  if (!isHostIn(address, subnet.cidr)) return `Enter an IP address inside ${subnet.cidr}.`;
  return address === subnet.gatewayIp ? `${address} is the gateway of the subnet.` : null;
}

/** The card as the API takes it. A fixed address gets its prefix and gateway from the subnet. */
export function nicPayload(nic: NicForm, subnets: SubnetChoice[]) {
  const { isPrimary, ip_allocation } = nic;
  const subnet = subnets.find((candidate) => candidate.id === nic.subnetId);
  if (!subnet) {
    return { isPrimary, network: nic.network, ip_allocation, ip_address: nic.ip_address };
  }
  return {
    isPrimary,
    subnetId: subnet.id,
    securityGroupIds: nic.securityGroupIds ?? [],
    ip_allocation,
    ...(ip_allocation === "static"
      ? {
          ip_address: nic.ip_address?.trim(),
          prefix: parseCidr(subnet.cidr)?.prefix,
          gateway: subnet.gatewayIp ?? undefined,
          dns_servers: subnet.dnsServers?.length ? subnet.dnsServers : undefined,
        }
      : {}),
  };
}
