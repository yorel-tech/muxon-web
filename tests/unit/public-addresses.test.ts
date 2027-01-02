import { describe, expect, it } from "vitest";
import {
  describeRange,
  describeUse,
  limitHint,
  poolLimits,
  toAssignmentInput,
  toLimitsInput,
  toPoolInput,
  whyNoAddress,
} from "@/lib/public-addresses";
import type { PublicAddress } from "@/types/networking";

const POOL = { cidr: "192.168.1.0/24", firstAddress: null, lastAddress: "192.168.1.253" };
const FORM = {
  name: " office ",
  cidr: "192.168.1.0/24",
  description: "",
  firstAddress: "",
  lastAddress: "",
};
const address = (host: number, values: Partial<PublicAddress> = {}): PublicAddress => ({
  assignmentId: "a",
  ipAddress: `192.168.1.${host}`,
  state: "FREE",
  ...values,
});

describe("a pool", () => {
  it("gives out all usable addresses without limits", () => {
    expect(poolLimits({ cidr: "10.0.0.0/24" })).toEqual({ first: "10.0.0.1", last: "10.0.0.254" });
    expect(poolLimits({ cidr: "10.0.0.0/31" })).toEqual({ first: "10.0.0.0", last: "10.0.0.1" });
    expect(poolLimits(POOL)).toEqual({ first: "192.168.1.1", last: "192.168.1.253" });
  });

  it("is sent without empty limits", () => {
    expect(toPoolInput({ ...FORM, lastAddress: " 192.168.1.253 " })).toEqual({
      name: "office",
      cidr: "192.168.1.0/24",
      description: undefined,
      firstAddress: undefined,
      lastAddress: "192.168.1.253",
    });
  });

  it.each([
    [{ name: " " }, /name/],
    [{ cidr: "192.168.1.0" }, /IPv4 range/],
    [{ firstAddress: "192.168.2.1" }, /not an address in/],
    [{ lastAddress: "router" }, /not an address in/],
    [{ firstAddress: "192.168.1.9", lastAddress: "192.168.1.8" }, /before/],
  ])("refuses %o", (values, problem) => {
    expect(toPoolInput({ ...FORM, ...values })).toMatch(problem);
  });
});

describe("an assignment", () => {
  it("is one address or a range of the pool", () => {
    expect(toAssignmentInput(POOL, "192.168.1.10", "")).toEqual({
      firstAddress: "192.168.1.10",
      lastAddress: "192.168.1.10",
    });
    expect(toAssignmentInput(POOL, "192.168.1.10", "192.168.1.9")).toMatch(/before/);
    expect(toAssignmentInput(POOL, "192.168.1.10", "192.168.1.254")).toMatch(/192.168.1.1 to/);
    expect(toAssignmentInput(POOL, "", "")).toMatch(/first address/);
    expect(toAssignmentInput(POOL, "192.168.1.10", "x")).toMatch(/leave the last/);
    expect(toAssignmentInput({ cidr: "10.0.0.0/8" }, "10.0.0.1", "10.9.0.1")).toMatch(/4096/);
  });

  it("says what has its addresses", () => {
    expect(describeRange("192.168.1.1", "192.168.1.1")).toBe("192.168.1.1");
    expect(describeUse([address(1)])).toBe("None");
    const used = [1, 2, 3, 4, 5, 6].map((host) => address(host, { state: "ALLOCATED" }));
    used[0].usedBy = "LOAD_BALANCER";
    expect(describeUse(used)).toMatch(/^192.168.1.1 \(load balancer\), .* 1 more$/);
  });
});

describe("a tenant without a free address", () => {
  it("is told which of the two it is", () => {
    expect(whyNoAddress([])).toMatch(/No public address is assigned/);
    expect(whyNoAddress([address(1, { state: "ALLOCATED" })])).toMatch(/You use all/);
    expect(whyNoAddress([address(1, { state: "RESERVED" }), address(2)])).toBeNull();
  });
});

describe("network limits", () => {
  it("are whole numbers", () => {
    const allowed = { vpnAllowed: true, outboundAllowed: false };
    const form = { maxVpcs: "3", maxSubnetsPerVpc: "0", ...allowed };
    expect(toLimitsInput(form)).toEqual({ maxVpcs: 3, maxSubnetsPerVpc: 0, ...allowed });
    expect(toLimitsInput({ ...form, maxVpcs: "-1" })).toMatch(/whole number/);
    expect(toLimitsInput({ ...form, maxVpcs: "" })).toMatch(/whole number/);
  });

  it("warn when they are below the use", () => {
    expect(limitHint("2", 3, "In use").isWarning).toBe(true);
    expect(limitHint("3", 3, "In use")).toEqual({ isWarning: false, text: "In use: 3." });
    expect(limitHint("", 3, "In use").isWarning).toBe(false);
  });
});
