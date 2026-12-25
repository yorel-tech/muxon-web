import { describe, expect, it } from "vitest";
import { datacenterQuotas } from "@/lib/quotas";

describe("datacenterQuotas", () => {
  it("keeps each datacenter's limits apart, ordered by name", () => {
    const quotas = datacenterQuotas([
      { id: "g2", datacenter: { id: "d2", name: "Oslo" }, limits: { maxVms: 3 } },
      {
        id: "g1",
        datacenter: { id: "d1", name: "Berlin" },
        limits: {
          maxVms: 10,
          maxCpus: 32,
          maxMemoryGb: 64,
          maxStorageGb: 500,
          storageClassLimitsGb: { standard: 400, fast: 100 },
        },
      },
    ]);

    expect(quotas.map((quota) => quota.datacenter)).toEqual(["Berlin", "Oslo"]);
    expect(quotas[0]).toMatchObject({ vms: "10", vcpus: "32", memory: "64", storage: "500" });
    expect(quotas[0].storageClasses).toEqual([
      { name: "fast", limit: 100 },
      { name: "standard", limit: 400 },
    ]);
    expect(quotas[1].vms).toBe("3");
  });

  it("calls a limit that is not set unlimited, and keeps a limit of 0", () => {
    const [quota] = datacenterQuotas([{ id: "g1", limits: { maxVms: 0, maxCpus: null } }]);

    expect(quota).toMatchObject({ vms: "0", vcpus: "Unlimited", memory: "Unlimited" });
    expect(datacenterQuotas([{ id: "g2", limits: null }])[0].storage).toBe("Unlimited");
  });

  it("leaves out datacenters the tenant has no access to", () => {
    expect(datacenterQuotas([{ id: "g1", access: false }])).toEqual([]);
  });
});
