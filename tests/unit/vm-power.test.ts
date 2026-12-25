import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiDelete, apiPost } from "@/lib/api";
import { runVmPowerAction } from "@/lib/api/vm";
import { jobName } from "@/lib/jobs";
import { POWER_JOB_TYPES, powerActions } from "@/lib/vm-power";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

describe("powerActions", () => {
  const all = () => true;

  it.each([
    ["ACTIVE", ["stop", "restart", "delete"]],
    ["STOPPED", ["start", "delete"]],
    ["SUSPENDED", ["restart", "delete"]],
    ["ERROR", ["restart", "delete"]],
    ["PENDING", ["delete"]],
    ["DELETING", []],
    ["DELETED", []],
  ])("offers what fits a VM that is %s", (status, expected) => {
    expect(powerActions({ status }, all)).toEqual(expected);
  });

  it("offers only what the user may do", () => {
    const only = (allowed: string) => (bucket: string, flag: string) =>
      bucket === "vm" && flag === allowed;
    expect(powerActions({ status: "ACTIVE" }, only("view"))).toEqual([]);
    expect(powerActions({ status: "ACTIVE" }, only("stop"))).toEqual(["stop"]);
    expect(powerActions({ status: "ACTIVE" }, only("start"))).toEqual(["restart"]);
    expect(powerActions({ status: "STOPPED" }, only("start"))).toEqual(["start"]);
    expect(powerActions({ status: "STOPPED" }, only("delete"))).toEqual(["delete"]);
  });

  it("has a name for the task of each action", () => {
    expect(Object.values(POWER_JOB_TYPES).map(jobName)).toEqual([
      "Start VM",
      "Stop VM",
      "Restart VM",
      "Delete VM",
    ]);
  });
});

describe("runVmPowerAction", () => {
  it.each(["start", "stop", "restart"] as const)("asks Core to %s the VM", async (action) => {
    vi.mocked(apiPost).mockResolvedValue({ operation_id: "job" });
    expect(await runVmPowerAction("t", "v", action)).toEqual({ operation_id: "job" });
    expect(apiPost).toHaveBeenCalledWith(`/api/v1/tenants/t/vms/v/${action}`);
    expect(apiDelete).not.toHaveBeenCalled();
  });

  it("deletes the VM itself", async () => {
    await runVmPowerAction("t", "v", "delete");
    expect(apiDelete).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v");
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("passes on why Core refused", async () => {
    vi.mocked(apiPost).mockRejectedValue(new ApiError(409, "VM must be stopped to start"));
    await expect(runVmPowerAction("t", "v", "start")).rejects.toThrow("VM must be stopped");
  });
});
