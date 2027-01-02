import { formatIpv4, parseCidr, parseIpv4 } from "@/lib/cidr";
import type { NetworkPolicy, PublicAddress, PublicIpPool } from "@/types/networking";

/** As the API has it: a longer range must be added in parts. */
const MAX_ASSIGNMENT = 4096;

export const countAddresses = (first: string, last: string): number =>
  (parseIpv4(last) ?? 0) - (parseIpv4(first) ?? 0) + 1;

/** "192.168.1.10" or "192.168.1.10 to 192.168.1.19". */
export const describeRange = (first: string, last: string): string =>
  first === last ? first : `${first} to ${last}`;

/** The addresses that the pool gives out: its limits, or all but the network and broadcast address. */
export function poolLimits(
  pool: Pick<PublicIpPool, "cidr" | "firstAddress" | "lastAddress">
): { first: string; last: string } | null {
  const range = parseCidr(pool.cidr);
  if (!range) return null;
  const edge = range.last - range.first > 1 ? 1 : 0;
  return {
    first: pool.firstAddress ?? formatIpv4(range.first + edge),
    last: pool.lastAddress ?? formatIpv4(range.last - edge),
  };
}

export interface PoolForm {
  name: string;
  cidr: string;
  description: string;
  firstAddress: string;
  lastAddress: string;
}

/** What the API takes, or what is wrong with the form. */
export function toPoolInput(form: PoolForm) {
  const name = form.name.trim();
  const range = parseCidr(form.cidr);
  if (!name) return "Enter a name.";
  if (!range) return "Enter an IPv4 range such as 203.0.113.0/24.";
  const [first, last] = [form.firstAddress.trim(), form.lastAddress.trim()];
  for (const text of [first, last]) {
    const address = parseIpv4(text);
    if (text && (address === null || address < range.first || address > range.last)) {
      return `${text} is not an address in ${form.cidr.trim()}.`;
    }
  }
  if (first && last && countAddresses(first, last) < 1) {
    return "The last address must not be before the first one.";
  }
  return {
    name,
    cidr: form.cidr.trim(),
    description: form.description.trim() || undefined,
    firstAddress: first || undefined,
    lastAddress: last || undefined,
  };
}

/** What the API takes, or what is wrong with the addresses. */
export function toAssignmentInput(
  pool: Pick<PublicIpPool, "cidr" | "firstAddress" | "lastAddress">,
  firstText: string,
  lastText: string
) {
  const firstAddress = firstText.trim();
  const lastAddress = lastText.trim() || firstAddress;
  const [first, last] = [parseIpv4(firstAddress), parseIpv4(lastAddress)];
  if (first === null) return "Enter the first address.";
  if (last === null) return "Enter an IPv4 address, or leave the last address empty.";
  const limits = poolLimits(pool);
  if (limits && (first < parseIpv4(limits.first)! || last > parseIpv4(limits.last)!)) {
    return `The pool has the addresses ${describeRange(limits.first, limits.last)}.`;
  }
  const count = last - first + 1;
  if (count < 1) return "The last address must not be before the first one.";
  if (count > MAX_ASSIGNMENT) return `Assign at most ${MAX_ASSIGNMENT} addresses at once.`;
  return { firstAddress, lastAddress };
}

const USES = {
  VM: "VM",
  NAT_GATEWAY: "NAT gateway",
  LOAD_BALANCER: "load balancer",
  VPN_TUNNEL: "VPN tunnel",
};

/** For example "192.168.1.10 (VM), 192.168.1.11 (not used)", or "None". */
export function describeUse(addresses: PublicAddress[]): string {
  const used = addresses.filter(({ state }) => state === "ALLOCATED");
  const shown = used
    .slice(0, 5)
    .map(({ ipAddress, usedBy }) => `${ipAddress} (${usedBy ? USES[usedBy] : "not used"})`);
  if (used.length > shown.length) shown.push(`${used.length - shown.length} more`);
  return shown.join(", ") || "None";
}

/** Why the tenant cannot allocate an address, or null when it can. */
export function whyNoAddress(addresses: PublicAddress[]): string | null {
  if (addresses.length === 0) {
    return "No public address is assigned to you in this datacenter. Ask your administrator for one.";
  }
  return addresses.some(({ state }) => state === "FREE")
    ? null
    : "You use all your public addresses in this datacenter. Release one, or ask your administrator for more.";
}

export interface LimitsForm {
  maxVpcs: string;
  maxSubnetsPerVpc: string;
  vpnAllowed: boolean;
  outboundAllowed: boolean;
}

export const toLimitsForm = (policy: NetworkPolicy): LimitsForm => ({
  maxVpcs: String(policy.maxVpcs),
  maxSubnetsPerVpc: String(policy.maxSubnetsPerVpc),
  vpnAllowed: policy.vpnAllowed,
  outboundAllowed: policy.outboundAllowed,
});

/** What the API takes, or what is wrong with the form. */
export function toLimitsInput(form: LimitsForm) {
  const [maxVpcs, maxSubnetsPerVpc] = [form.maxVpcs, form.maxSubnetsPerVpc].map((text) =>
    /^\d{1,6}$/.test(text.trim()) ? Number(text) : null
  );
  if (maxVpcs === null || maxSubnetsPerVpc === null) return "Enter a whole number for each limit.";
  return {
    maxVpcs,
    maxSubnetsPerVpc,
    vpnAllowed: form.vpnAllowed,
    outboundAllowed: form.outboundAllowed,
  };
}

/** How much is used, with a warning when the limit is below it. */
export function limitHint(limit: string, used: number, what: string) {
  const isWarning = limit.trim() !== "" && Number(limit) < used;
  return {
    isWarning,
    text: isWarning
      ? `${what}: ${used}. Nothing is removed, but new ones are refused.`
      : `${what}: ${used}.`,
  };
}
