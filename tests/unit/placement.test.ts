import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiDelete, apiPost, apiPut } from "@/lib/api";
import {
  describeConditions,
  describeDevices,
  describeProfile,
  describeShares,
  readShares,
  describeEffect,
  describeGroupRule,
  describeMissing,
  describePreview,
  deviceLimits,
  hostGroups,
  needsStop,
  placementRefusal,
  policyProblem,
  previewPolicy,
  setVmGroup,
  usableDevices,
  type PlacementPolicyInput,
} from "@/lib/placement";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const POLICY: PlacementPolicyInput = {
  name: "Windows",
  hostGroupId: "h-1",
  effect: "RUN_ON",
  strength: "REQUIRED",
  exclusive: false,
  osTypes: ["windows"],
  tenantIds: [],
  templateIds: [],
  deviceTypeIds: [],
};
const NO_CONDITIONS = { osTypes: [], tenants: [], templates: [], deviceTypes: [] };

describe("policies in words", () => {
  it("says which VMs a policy is for", () => {
    expect(describeConditions({ ...NO_CONDITIONS, osTypes: ["windows"] })).toBe("Windows VMs");
    expect(
      describeConditions({
        osTypes: ["bsd", "linux"],
        deviceTypes: [{ id: "d", name: "l40s" }],
        tenants: [
          { id: "a", name: "Acme" },
          { id: "b", name: "Beta" },
          { id: "c", name: null },
        ],
        templates: [{ id: "t", name: "Golden" }],
      })
    ).toBe("Linux or BSD VMs with l40s of Acme, Beta or (deleted) from Golden");
  });

  it("says what a policy does", () => {
    const hostGroup = { id: "h-1", name: "licensed" };
    const say = (effect: "RUN_ON" | "KEEP_OFF", strength: "REQUIRED" | "PREFERRED") =>
      describeEffect({ effect, strength, exclusive: false, hostGroup });
    expect(say("RUN_ON", "REQUIRED")).toBe("Must run on licensed");
    expect(say("RUN_ON", "PREFERRED")).toBe("Run if possible on licensed");
    expect(say("KEEP_OFF", "REQUIRED")).toBe("Must stay off licensed");
    expect(say("KEEP_OFF", "PREFERRED")).toBe("Stay off if possible: licensed");
    expect(
      describeEffect({ effect: "RUN_ON", strength: "REQUIRED", exclusive: true, hostGroup })
    ).toBe("Must run on licensed, which no other VMs may use");
  });

  it("says what a policy would find", () => {
    expect(describePreview({ vms: 5, broken: 2 })).toBe(
      "This applies to 5 VMs. 2 VMs break it and will not be moved."
    );
    expect(describePreview({ vms: 1, broken: 1 })).toBe(
      "This applies to 1 VM. 1 VM breaks it and will not be moved."
    );
    expect(describePreview({ vms: 0, broken: 0 })).toBe("This applies to 0 VMs. None breaks it.");
  });

  it("finds what is missing in a policy", () => {
    expect(policyProblem(POLICY)).toBeNull();
    expect(policyProblem({ ...POLICY, name: " " })).toBe("Enter a name.");
    expect(policyProblem({ ...POLICY, hostGroupId: "" })).toBe("Select a host group.");
    expect(policyProblem({ ...POLICY, osTypes: [] })).toBe("Say which VMs the policy is for.");
    expect(policyProblem({ ...POLICY, osTypes: [], deviceTypeIds: ["d"] })).toBeNull();
  });

  it("says the rule of a group", () => {
    expect(describeGroupRule("APART", "REQUIRED")).toBe("On different servers, always");
    expect(describeGroupRule("TOGETHER", "PREFERRED")).toBe("On one server, when possible");
  });
});

describe("devices", () => {
  const type = (name: string, limit: number, used: number) => ({
    name,
    kind: "PCI" as const,
    limit,
    used,
    available: true,
  });

  it("offers types with a limit, and says how many are left", () => {
    const deviceTypes = [type("l40s", 4, 1), type("nic", 0, 0), type("a100", 1, 2)];
    expect(
      usableDevices({ cpuTypes: [], deviceTypes }).map(({ name, left }) => [name, left])
    ).toEqual([
      ["l40s", 3],
      ["a100", 0],
    ]);
    expect(usableDevices(null)).toEqual([]);
  });

  it("names the devices of a VM", () => {
    expect(describeDevices([{ type: "l40s", count: 2 }, { type: "nic" }])).toBe("2 × l40s, nic");
    expect(describeDevices([])).toBeUndefined();
  });

  it("needs a stopped VM for PCI devices only", () => {
    expect(needsStop("PCI", { status: "ACTIVE" })).toBe(true);
    expect(needsStop("PCI", { status: "STOPPED" })).toBe(false);
    expect(needsStop("USB", { status: "ACTIVE" })).toBe(false);
  });

  it("says what a device that is not plugged in does", () => {
    const missing = { node: { id: "n", name: "pve-1" }, source: "dongle" };
    expect(describeMissing(missing)).toBe("pve-1: dongle is not plugged in");
    expect(describeMissing({ ...missing, vm: { id: "v", name: "erp" } })).toBe(
      "pve-1: dongle is not plugged in, so the VM erp cannot start"
    );
  });

  it("leaves types without a limit out of what it saves", () => {
    expect(deviceLimits({ l40s: "4", nic: "", a100: "0", bad: "-1", half: "1.5" })).toEqual({
      l40s: 4,
    });
  });
});

describe("a refused placement", () => {
  const refusal = (details?: Record<string, string>, code = "PLACEMENT_IMPOSSIBLE") =>
    placementRefusal(new ApiError(422, "No server can run it", code, "None is free", details));

  it("belongs to the field that caused it", () => {
    expect(refusal({ placementGroup: "x" })).toEqual({ field: "group", message: "None is free" });
    expect(refusal({ deviceType: "x", policy: "y" })?.field).toBe("devices");
    expect(refusal({ cpuType: "x" })?.field).toBe("cpuType");
    expect(refusal({ memory: "x" })?.field).toBe("memory");
    expect(refusal({ storage: "x" })?.field).toBe("storage");
  });

  it("belongs to no field when it was a policy", () => {
    expect(refusal({ policy: "x" })).toEqual({ field: null, message: "None is free" });
    expect(refusal()?.field).toBeNull();
  });

  it("is not any other error", () => {
    expect(refusal({}, "QUOTA_EXCEEDED")).toBeNull();
    expect(placementRefusal(new Error("offline"))).toBeNull();
  });
});

describe("calls", () => {
  it("adds without an ID and changes with one", async () => {
    const body = { name: "licensed", nodeIds: ["n-1"] };
    await hostGroups.save("dc-1", null, body);
    await hostGroups.save("dc-1", "h-1", body);
    expect(apiPost).toHaveBeenCalledWith("/api/v1/datacenters/dc-1/host-groups", body);
    expect(apiPut).toHaveBeenCalledWith("/api/v1/datacenters/dc-1/host-groups/h-1", body);
  });

  it("previews a change without counting the old policy", async () => {
    await previewPolicy("dc-1", "p-1", POLICY);
    expect(apiPost).toHaveBeenCalledWith(
      "/api/v1/datacenters/dc-1/placement-policies/preview?replaces=p-1",
      POLICY
    );
  });

  it("moves a VM to another group, or takes it out of its group", async () => {
    const vm = { id: "vm-1", placement_group: { id: "g-1", name: "db" } };
    const path = (group: string) =>
      `/api/v1/tenants/t-1/datacenters/dc-1/placement-groups/${group}/vms/vm-1`;
    await setVmGroup("t-1", "dc-1", vm, "g-2");
    expect(vi.mocked(apiPut).mock.calls[0][0]).toBe(path("g-2"));
    expect(apiDelete).not.toHaveBeenCalled();
    await setVmGroup("t-1", "dc-1", vm, null);
    expect(vi.mocked(apiDelete).mock.calls[0][0]).toBe(path("g-1"));
  });
});

describe("shares of a card", () => {
  it("says what a profile is, as far as it is known", () => {
    expect(describeProfile({ id: "nvidia-660", name: "RTXA5000-8Q", memoryMb: 8192 })).toBe(
      "RTXA5000-8Q, 8 GB (nvidia-660)"
    );
    expect(describeProfile({ id: "nvidia-660" })).toBe("nvidia-660");
  });

  it("says how a type splits its cards", () => {
    expect(describeShares({ profile: "nvidia-660", sharesPerDevice: 3 })).toBe(
      "nvidia-660, 3 VMs per card"
    );
    expect(describeShares({ profile: "nvidia-665", sharesPerDevice: 1 })).toBe(
      "nvidia-665, 1 VM per card"
    );
    expect(describeShares({ profile: null })).toBeNull();
  });

  it("reads the fields and says what is wrong", () => {
    expect(readShares({ profile: " nvidia-660 ", perDevice: "3", perVm: "" })).toEqual({
      profile: "nvidia-660",
      sharesPerDevice: 3,
      sharesPerVm: null,
    });
    expect(readShares({ profile: "nvidia-660", perDevice: "3", perVm: "1" })).toMatchObject({
      sharesPerVm: 1,
    });
    expect(readShares({ profile: "", perDevice: "3", perVm: "" })).toMatch(/profile/);
    for (const perDevice of ["", "0", "-1", "1.5", "two"]) {
      expect(readShares({ profile: "x", perDevice, perVm: "" })).toMatch(/share one card/);
    }
    expect(readShares({ profile: "x", perDevice: "3", perVm: "0" })).toMatch(/shares a VM/);
  });
});
