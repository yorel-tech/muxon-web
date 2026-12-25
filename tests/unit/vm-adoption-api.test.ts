import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiDelete, apiGet, apiPost } from "@/lib/api";
import { adoptVm, fetchTenantAccess, fetchUnmanagedVms, releaseVm } from "@/lib/api/vm-adoption";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

describe("adopting VMs", () => {
  it("lists, adopts and releases", async () => {
    vi.mocked(apiGet).mockResolvedValue({ items: [{ externalId: "101" }] });
    expect(await fetchUnmanagedVms("d")).toEqual([{ externalId: "101" }]);
    expect(apiGet).toHaveBeenCalledWith("/api/v1/datacenters/d/unmanaged-vms");

    const request = { externalId: "101", tenantDatacenterGrantId: "g" };
    await adoptVm("d", request);
    expect(apiPost).toHaveBeenCalledWith("/api/v1/datacenters/d/adopted-vms", request);

    await releaseVm("d", "v");
    expect(apiDelete).toHaveBeenCalledWith("/api/v1/datacenters/d/adopted-vms/v");
  });
});

describe("fetchTenantAccess", () => {
  it("requires a storage class when the tenant has limits by class", async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({ id: "g", limits: { storageClassLimitsGb: { fast: 10 } } })
      .mockResolvedValueOnce(["fast"]);
    expect(await fetchTenantAccess("t", "d")).toEqual({
      grantId: "g",
      storageClassRequired: true,
      storageClasses: ["fast"],
    });
  });

  it("is null without access, or when access is turned off", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(404, "Not found"));
    expect(await fetchTenantAccess("t", "d")).toBeNull();
    vi.mocked(apiGet).mockResolvedValueOnce({ id: "g", access: false });
    expect(await fetchTenantAccess("t", "d")).toBeNull();
  });

  it("passes on other errors", async () => {
    vi.mocked(apiGet).mockRejectedValue(new ApiError(502, "Bad gateway"));
    await expect(fetchTenantAccess("t", "d")).rejects.toThrow("Bad gateway");
  });
});
