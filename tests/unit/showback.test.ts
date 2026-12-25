import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiPost } from "@/lib/api";
import {
  blueprintEstimate,
  estimateCost,
  formatMoney,
  formatPrice,
  recentMonths,
  vmEstimate,
} from "@/lib/showback";

vi.mock("@/lib/api", () => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const post = vi.mocked(apiPost);

beforeEach(() => post.mockReset());

describe("recentMonths", () => {
  it("goes back over the turn of the year", () => {
    expect(recentMonths(3, new Date("2027-01-31T12:00:00Z"))).toEqual([
      "2027-01",
      "2026-12",
      "2026-11",
    ]);
  });

  it("uses the month in UTC", () => {
    expect(recentMonths(1, new Date("2026-12-31T23:30:00-05:00"))).toEqual(["2027-01"]);
  });
});

describe("money", () => {
  it("shows no amount without a currency", () => {
    expect(formatMoney(12, null)).toBe("—");
  });

  it("rounds amounts, but keeps small unit prices", () => {
    expect(formatMoney(12.345, "EUR")).toContain("12.35");
    expect(formatPrice(0.0125, "EUR")).toContain("0.0125");
  });

  it("follows the decimals of the currency", () => {
    expect(formatMoney(1200, "JPY")).not.toContain(".");
  });
});

describe("estimateCost", () => {
  it("asks for VMs and for blueprints at their own address", async () => {
    const vm = { cpus: 2, memoryMb: 4096, disks: [{ sizeMb: 1024 }] };
    await estimateCost(vmEstimate("t", [vm]));
    expect(post).toHaveBeenLastCalledWith("/api/v1/tenants/t/cost-estimates", { vms: [vm] });

    const body = { tenantDatacenterGrantId: "g", inputs: { servers: 2 } };
    await estimateCost(blueprintEstimate("t", "b", body));
    expect(post).toHaveBeenLastCalledWith("/api/v1/tenants/t/blueprints/b/cost-estimates", body);
  });

  it("passes a failure on to the form", async () => {
    post.mockRejectedValueOnce(new Error("Broken"));
    await expect(estimateCost(vmEstimate("t", []))).rejects.toThrow("Broken");
  });
});
