/** An IPv4 network: the first and last address as numbers. */
export interface Ipv4Range {
  first: number;
  last: number;
  prefix: number;
}

/** The address as a number, or null when the text is not an IPv4 address. */
export function parseIpv4(text: string): number | null {
  const parts = text.trim().split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value;
}

export function formatIpv4(value: number): string {
  return [2 ** 24, 2 ** 16, 2 ** 8, 1].map((unit) => Math.floor(value / unit) % 256).join(".");
}

/** Null for anything but `a.b.c.d/n`. Bits after the prefix are ignored. */
export function parseCidr(text: string): Ipv4Range | null {
  const match = /^([\d.]+)\/(\d|[12]\d|3[0-2])$/.exec(text.trim());
  const address = match && parseIpv4(match[1]);
  if (!match || address === null) return null;
  const prefix = Number(match[2]);
  const size = 2 ** (32 - prefix);
  const first = Math.floor(address / size) * size;
  return { first, last: first + size - 1, prefix };
}

/** Whether the address is the first of its network, as in 10.0.1.0/24 but not 10.0.1.5/24. */
function isNetworkAddress(cidr: string, range: Ipv4Range): boolean {
  return parseIpv4(cidr.trim().split("/")[0]) === range.first;
}

export function containsRange(outer: Ipv4Range, inner: Ipv4Range): boolean {
  return inner.first >= outer.first && inner.last <= outer.last;
}

export function overlaps(a: Ipv4Range, b: Ipv4Range): boolean {
  return a.first <= b.last && b.first <= a.last;
}

const PRIVATE_RANGES = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].map((cidr) =>
  parseCidr(cidr)!
);

/** Why the text cannot be the address range of a VPC, or null when it can. */
export function vpcCidrError(cidr: string): string | null {
  const range = parseCidr(cidr);
  if (!range) return "Enter an IPv4 range such as 10.0.0.0/16.";
  if (!isNetworkAddress(cidr, range)) {
    return `The range must start at its first address: ${formatIpv4(range.first)}/${range.prefix}.`;
  }
  if (!PRIVATE_RANGES.some((outer) => containsRange(outer, range))) {
    return "Use a private range: inside 10.0.0.0/8, 172.16.0.0/12 or 192.168.0.0/16.";
  }
  return null;
}

/** Why the text cannot be a new subnet of the VPC, or null when it can. */
export function subnetCidrError(cidr: string, vpcCidr: string, usedCidrs: string[]): string | null {
  const range = parseCidr(cidr);
  if (!range) return "Enter an IPv4 range such as 10.0.1.0/24.";
  if (!isNetworkAddress(cidr, range)) {
    return `The range must start at its first address: ${formatIpv4(range.first)}/${range.prefix}.`;
  }
  if (range.prefix > 30) return "A subnet needs room for at least two hosts: use /30 or larger.";
  const vpc = parseCidr(vpcCidr);
  if (vpc && !containsRange(vpc, range)) return `The range must be inside the VPC's ${vpcCidr}.`;
  const clash = usedCidrs.find((used) => {
    const other = parseCidr(used);
    return other !== null && overlaps(range, other);
  });
  return clash ? `The range overlaps the subnet ${clash}.` : null;
}

/** The first free /24 of the VPC (or a quarter of a smaller VPC), or "" when it is full. */
export function suggestSubnetCidr(vpcCidr: string, usedCidrs: string[]): string {
  const vpc = parseCidr(vpcCidr);
  if (!vpc) return "";
  const prefix = Math.max(24, Math.min(30, vpc.prefix + (vpc.prefix >= 24 ? 2 : 0)));
  const size = 2 ** (32 - prefix);
  const used = usedCidrs.map(parseCidr).filter((range): range is Ipv4Range => range !== null);
  let first = vpc.first;
  while (first + size - 1 <= vpc.last) {
    const candidate = { first, last: first + size - 1, prefix };
    const clash = used.find((range) => overlaps(range, candidate));
    if (!clash) return `${formatIpv4(first)}/${prefix}`;
    // Continue at the next multiple of the size behind the subnet that is in the way.
    first = Math.max(first + size, Math.ceil((clash.last + 1) / size) * size);
  }
  return "";
}

/** The first host address of a network, the usual address of its gateway. */
export function firstHost(cidr: string): string {
  const range = parseCidr(cidr);
  return range && range.prefix <= 30 ? formatIpv4(range.first + 1) : "";
}

/** Whether a host can have this address in the network: not the network or broadcast address. */
export function isHostIn(address: string, cidr: string): boolean {
  const value = parseIpv4(address);
  const range = parseCidr(cidr);
  return value !== null && range !== null && value > range.first && value < range.last;
}
