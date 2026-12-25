import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGet } from "@/lib/api";
import { fetchAllPages, fetchTenantDatacenters, fetchVpcs, vpcApi } from "@/lib/api/networking";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
}));
const get = vi.mocked(apiGet);

beforeEach(() => get.mockReset());

describe("fetchAllPages", () => {
  it("asks for pages until it has everything", async () => {
    get.mockResolvedValueOnce({ total: 3, items: [1, 2] });
    get.mockResolvedValueOnce({ total: 3, items: [3] });
    expect(await fetchAllPages("/things?kind=a")).toEqual([1, 2, 3]);
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      "/things?kind=a&page=1&perPage=100",
      "/things?kind=a&page=2&perPage=100",
    ]);
  });

  it("stops at an empty page, also when the total says there is more", async () => {
    get.mockResolvedValueOnce({ total: 5, items: [1] });
    get.mockResolvedValueOnce({ total: 5, items: [] });
    expect(await fetchAllPages("/things")).toEqual([1]);
  });
});

describe("what the lists leave out", () => {
  it("skips datacenters that the tenant lost access to", async () => {
    get.mockResolvedValue({
      total: 2,
      items: [
        { id: "g1", datacenterId: "d1", datacenter: { name: "Frankfurt" }, access: true },
        { id: "g2", datacenterId: "d2", access: false },
      ],
    });
    expect(await fetchTenantDatacenters("t")).toEqual([
      { grantId: "g1", id: "d1", name: "Frankfurt" },
    ]);
  });

  it("skips VPCs that are being deleted", async () => {
    get.mockResolvedValue({
      total: 2,
      items: [
        { id: "a", status: "ACTIVE" },
        { id: "b", status: "DELETING" },
      ],
    });
    expect((await fetchVpcs("t")).map(({ id }) => id)).toEqual(["a"]);
  });
});

describe("internetGateway", () => {
  it("is null when the VPC has none, and fails for other reasons", async () => {
    get.mockRejectedValueOnce(new ApiError(404, "Not found"));
    expect(await vpcApi("t", "v").internetGateway()).toBeNull();
    get.mockRejectedValueOnce(new ApiError(500, "Broken"));
    await expect(vpcApi("t", "v").internetGateway()).rejects.toThrow("Broken");
  });
});
