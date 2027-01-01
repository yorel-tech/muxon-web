import { afterEach, describe, expect, it, vi } from "vitest";
import { alertLink, alertTitle, type PlatformAlert } from "@/lib/alerts";
import { ApiError, apiPut } from "@/lib/api";
import {
  describeGrantGuarantee,
  describeLimit,
  describeShare,
  describeVmGuarantee,
  formatAmount,
  ownGuaranteeProblem,
  policyProblem,
  saveVmGuarantee,
  typedNumber,
  type CapacityAmounts,
} from "@/lib/capacity";
import { placementRefusal } from "@/lib/placement";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiPut: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const GB = 1024;
const MEMORY: CapacityAmounts = {
  installed: 256 * GB,
  usable: 240 * GB,
  given: 100 * GB,
  limits: 200 * GB,
  tenantsWithoutLimit: 0,
  limitsExceedHardware: false,
};

describe("the limit of a tenant", () => {
  it("says what no other tenant was promised", () => {
    // 50 of the 200 GB are its own.
    expect(describeLimit("memory", MEMORY, 50 * GB, 50 * GB)).toEqual({
      text: "The limits of other tenants leave 90 GB of 240 GB.",
      isWarning: false,
    });
    expect(describeLimit("memory", MEMORY, 50 * GB, 90 * GB).isWarning).toBe(false);
  });

  it("warns as soon as the limits are more than the servers have", () => {
    const { text, isWarning } = describeLimit("memory", MEMORY, 50 * GB, 91 * GB);
    expect(isWarning).toBe(true);
    expect(text).toContain(
      "The limits of all tenants are then 241 GB, and the servers have 240 GB"
    );
  });

  it("does not warn about a tenant without a limit, and never says less than nothing", () => {
    const over = { ...MEMORY, limits: 300 * GB };
    expect(describeLimit("memory", over, null, null)).toEqual({
      text: "The limits of other tenants leave 0 GB of 240 GB.",
      isWarning: false,
    });
  });
});

describe("the guaranteed share of a tenant", () => {
  const share = (values: object) =>
    describeShare("memory", {
      limit: 100 * GB,
      percent: 50,
      current: 0,
      guaranteeable: 80 * GB,
      ...values,
    });

  it("says what is held, and what can be", () => {
    expect(share({})).toEqual({
      text: "50 GB will be held for the tenant. Up to 80 GB can be held.",
      isWarning: false,
    });
  });

  it("counts what the tenant already has as possible", () => {
    expect(share({ percent: 100, current: 20 * GB }).isWarning).toBe(false);
    expect(share({ percent: 100, current: 19 * GB }).isWarning).toBe(true);
  });

  it("needs a limit and a whole percentage", () => {
    expect(share({ limit: null })).toEqual({ text: "A guarantee needs a limit.", isWarning: true });
    for (const percent of [-1, 101, 12.5, NaN]) {
      expect(share({ percent }).text).toBe("Enter a whole number from 0 to 100.");
    }
    expect(share({ limit: null, percent: 0 }).isWarning).toBe(false);
    expect(share({ percent: null, guaranteeable: undefined }).text).toBe(
      "Nothing is held for the tenant."
    );
  });
});

describe("the capacity policy", () => {
  const policy = { memoryRatio: 1, cpuRatio: 4, spareServers: 1 };

  it("accepts what the API accepts", () => {
    expect(policyProblem(policy, 3)).toBeNull();
    expect(policyProblem({ memoryRatio: null, cpuRatio: null, spareServers: 0 }, 1)).toBeNull();
  });

  it("names what is wrong", () => {
    expect(policyProblem({ ...policy, memoryRatio: 0.9 }, 3)).toContain("memory ratio");
    expect(policyProblem({ ...policy, memoryRatio: NaN }, 3)).toContain("memory ratio");
    expect(policyProblem({ ...policy, cpuRatio: 17 }, 3)).toContain("CPU ratio");
    expect(policyProblem({ ...policy, spareServers: 1.5 }, 3)).toContain("number of servers");
    expect(policyProblem({ ...policy, spareServers: 3 }, 3)).toContain("At least one server");
  });
});

describe("the guarantee of a VM", () => {
  const size = { cpus: 4, memoryMb: 8 * GB };

  it("is at most the size of the VM", () => {
    expect(ownGuaranteeProblem({ cpus: 4, memoryMb: 8 * GB }, size)).toBeNull();
    expect(ownGuaranteeProblem({ cpus: null, memoryMb: null }, size)).toBeNull();
    expect(ownGuaranteeProblem({ cpus: 0, memoryMb: 0 }, size)).toBeNull();
    expect(ownGuaranteeProblem({ cpus: 4.5, memoryMb: null }, size)).toContain("CPUs");
    expect(ownGuaranteeProblem({ cpus: null, memoryMb: 8 * GB + 1 }, size)).toContain("memory");
    expect(ownGuaranteeProblem({ cpus: null, memoryMb: NaN }, size)).toContain("memory");
  });

  it("is saved for both resources", async () => {
    await saveVmGuarantee("t-1", "vm-1", { cpus: 1, memoryMb: null });
    expect(apiPut).toHaveBeenCalledWith("/api/v1/tenants/t-1/vms/vm-1/guarantee", {
      cpus: 1,
      memoryMb: null,
    });
  });

  it("says where it comes from", () => {
    expect(describeVmGuarantee("cpu", 1, true)).toBe("1 CPU, set for this VM");
    expect(describeVmGuarantee("memory", 4 * GB, false)).toBe("4 GB, the share of the tenant");
  });

  it("has its own place for a refusal", () => {
    const refused = new ApiError(422, "422: x", "GUARANTEE_EXCEEDED", "Only 2 GB are left.");
    expect(placementRefusal(refused)).toEqual({
      field: "guarantee",
      message: "Only 2 GB are left.",
    });
  });
});

it("shows what a tenant has guaranteed and uses", () => {
  const guarantee = {
    cpuPercent: 0,
    memoryPercent: 50,
    cpus: 0,
    memoryMb: 50 * GB,
    usedCpus: 0,
    usedMemoryMb: 12 * GB,
  };
  expect(describeGrantGuarantee(guarantee)).toBe("50 GB of memory (12 GB used)");
  expect(describeGrantGuarantee({ ...guarantee, memoryPercent: 0 })).toBe("None");
});

it("tells an empty field from a wrong one", () => {
  expect(typedNumber(" ")).toBeNull();
  expect(typedNumber("1.5")).toBe(1.5);
  expect(typedNumber("much")).toBeNaN();
  expect(formatAmount("cpu", 12.5)).toBe("12.5 CPUs");
});

it("leads from the alert to the datacenter", () => {
  const alert = {
    rule: "GUARANTEES_NOT_COVERED",
    resourceType: "DATACENTER",
    resourceId: "dc-1",
    resourceName: "Frankfurt",
  } as PlatformAlert;
  expect(alertTitle(alert)).toBe("The servers no longer cover the guarantees: Frankfurt");
  expect(alertLink(alert)).toBe("/system/datacenters/dc-1");
});
