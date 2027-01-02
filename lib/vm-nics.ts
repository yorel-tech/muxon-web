import { isHostIn, parseIpv4 } from "@/lib/cidr";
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
  /** Only for a fixed address without a subnet. */
  prefix?: string;
  gateway?: string;
}

/** How a card can get its address. A subnet has no DHCP server, and only a subnet has free ones. */
export function ipAllocations(
  inSubnet: boolean
): { value: NicForm["ip_allocation"]; label: string }[] {
  return [
    inSubnet ? { value: "pool", label: "Automatic" } : { value: "dhcp", label: "DHCP" },
    { value: "static", label: "Static" },
  ];
}

/** True if a card gets an address that a system installed from an ISO does not know about. */
export function needsAddressByHand(nics: NicForm[], fromIso: boolean): boolean {
  return fromIso && nics.some((nic) => nic.ip_allocation !== "dhcp");
}

/** What is wrong with a card's address. */
export function nicError(nic: NicForm, subnets: SubnetChoice[]): string | null {
  if (!nic.subnetId) return nic.ip_allocation === "static" ? plainAddressError(nic) : null;
  const subnet = subnets.find((candidate) => candidate.id === nic.subnetId);
  if (!subnet) return "Select a network again: the subnet is not available in this datacenter.";
  if (nic.ip_allocation !== "static") return null;
  const address = nic.ip_address?.trim() ?? "";
  if (!isHostIn(address, subnet.cidr)) return `Enter an IP address inside ${subnet.cidr}.`;
  return address === subnet.gatewayIp ? `${address} is the gateway of the subnet.` : null;
}

function plainAddressError(nic: NicForm): string | null {
  const prefix = Number(nic.prefix);
  if (parseIpv4(nic.ip_address ?? "") === null) return "Enter an IPv4 address.";
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) {
    return "Enter a prefix length between 1 and 32, such as 24.";
  }
  return nic.gateway?.trim() && parseIpv4(nic.gateway) === null
    ? "The gateway must be an IPv4 address."
    : null;
}

/** The card as the API takes it. In a subnet, prefix, gateway and DNS come from there. */
export function nicPayload(nic: NicForm, subnets: SubnetChoice[]) {
  const { isPrimary, ip_allocation } = nic;
  const subnet = subnets.find((candidate) => candidate.id === nic.subnetId);
  if (!subnet) {
    return {
      isPrimary,
      network: nic.network,
      ip_allocation,
      ...(ip_allocation === "static"
        ? {
            ip_address: nic.ip_address?.trim(),
            prefix: Number(nic.prefix),
            gateway: nic.gateway?.trim() || undefined,
          }
        : {}),
    };
  }
  return {
    isPrimary,
    subnetId: subnet.id,
    securityGroupIds: nic.securityGroupIds ?? [],
    ip_allocation,
    ...(ip_allocation === "static" ? { ip_address: nic.ip_address?.trim() } : {}),
  };
}
