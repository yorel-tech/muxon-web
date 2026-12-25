import { describe, expect, it } from "vitest";
import {
  firstHost,
  isHostIn,
  parseCidr,
  parseIpv4,
  subnetCidrError,
  suggestSubnetCidr,
  vpcCidrError,
} from "@/lib/cidr";

describe("addresses", () => {
  it("reads whole IPv4 addresses only", () => {
    expect(parseIpv4("10.0.0.1")).toBe(167772161);
    for (const wrong of ["", "10.0.0", "10.0.0.256", "10.0.0.01", "10.0.0.x", "::1"]) {
      expect(parseIpv4(wrong)).toBeNull();
    }
  });

  it("reads ranges and ignores the bits after the prefix", () => {
    expect(parseCidr("10.0.1.77/24")).toEqual(parseCidr("10.0.1.0/24"));
    for (const wrong of ["10.0.0.0", "10.0.0.0/33", "10.0.0/24", "text/24"]) {
      expect(parseCidr(wrong)).toBeNull();
    }
  });

  it("knows which addresses a VM or gateway can have", () => {
    expect(firstHost("10.0.1.0/24")).toBe("10.0.1.1");
    expect(isHostIn("10.0.1.20", "10.0.1.0/24")).toBe(true);
    expect(isHostIn("10.0.2.20", "10.0.1.0/24")).toBe(false);
    expect(isHostIn("10.0.1.0", "10.0.1.0/24")).toBe(false);
    expect(isHostIn("10.0.1.255", "10.0.1.0/24")).toBe(false);
  });
});

describe("ranges of VPCs and subnets", () => {
  it("accepts a private VPC range and explains others", () => {
    expect(vpcCidrError("10.0.0.0/16")).toBeNull();
    expect(vpcCidrError("8.8.0.0/16")).toBeTruthy();
    expect(vpcCidrError("nonsense")).toBeTruthy();
  });

  it("keeps subnets inside the VPC and apart from each other", () => {
    const used = ["10.0.0.0/24"];
    expect(subnetCidrError("10.0.1.0/24", "10.0.0.0/16", used)).toBeNull();
    expect(subnetCidrError("10.1.0.0/24", "10.0.0.0/16", used)).toBeTruthy();
    expect(subnetCidrError("10.0.0.128/25", "10.0.0.0/16", used)).toBeTruthy();
    expect(subnetCidrError("10.0.1", "10.0.0.0/16", used)).toBeTruthy();
  });

  it("suggests the first free range", () => {
    expect(suggestSubnetCidr("10.0.0.0/16", [])).toBe("10.0.0.0/24");
    expect(suggestSubnetCidr("10.0.0.0/16", ["10.0.0.0/24", "10.0.2.0/24"])).toBe("10.0.1.0/24");
  });
});
