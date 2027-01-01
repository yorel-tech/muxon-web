import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiDelete, apiGet, apiPost } from "@/lib/api";
import {
  addVmDevice,
  addVmDisk,
  addVmNic,
  fetchVmStorageClasses,
  removeVmDevice,
  removeVmDisk,
  removeVmNic,
} from "@/lib/api/vm";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

describe("changing a VM's devices", () => {
  it("adds and removes disks", async () => {
    await addVmDisk("t", "v", { sizeMb: 2048, storageClass: "fast" });
    await removeVmDisk("t", "v", 1);
    expect(apiPost).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/disks", {
      sizeMb: 2048,
      storageClass: "fast",
    });
    expect(apiDelete).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/disks/1");
  });

  it("adds and removes network cards", async () => {
    await addVmNic("t", "v", { subnetId: "s", securityGroupIds: ["g"] });
    await removeVmNic("t", "v", 2);
    expect(apiPost).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/nics", {
      subnetId: "s",
      securityGroupIds: ["g"],
    });
    expect(apiDelete).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/nics/2");
  });

  it("adds and removes devices of the server", async () => {
    await addVmDevice("t", "v", "l40s");
    await removeVmDevice("t", "v", 3);
    expect(apiPost).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/devices", { type: "l40s" });
    expect(apiDelete).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/devices/3");
  });

  it("passes on why a change was refused", async () => {
    vi.mocked(apiDelete).mockRejectedValue(new ApiError(409, "The boot disk cannot be removed"));
    await expect(removeVmDisk("t", "v", 0)).rejects.toThrow("The boot disk cannot be removed");
  });
});

describe("fetchVmStorageClasses", () => {
  it("accepts a bare list and a list of items", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce(["standard", ""]);
    expect(await fetchVmStorageClasses("t", "d")).toEqual(["standard"]);
    vi.mocked(apiGet).mockResolvedValueOnce({ items: ["fast"] });
    expect(await fetchVmStorageClasses("t", "d")).toEqual(["fast"]);
    expect(apiGet).toHaveBeenCalledWith("/api/v1/tenants/t/datacenters/d/storage-classes");
  });
});
