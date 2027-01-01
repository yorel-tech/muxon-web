import { afterEach, describe, expect, it, vi } from "vitest";
import { apiGet } from "@/lib/api";
import {
  defaultClassOptions,
  fetchDefaultStorageClass,
  localStorages,
} from "@/lib/storage-classes";

vi.mock("@/lib/api", () => ({ apiGet: vi.fn() }));
afterEach(() => vi.resetAllMocks());

describe("the default that a tenant gets", () => {
  const defaultWith = (effectiveSettings?: object) => {
    vi.mocked(apiGet).mockResolvedValue({ effectiveSettings });
    return fetchDefaultStorageClass("t", "dc");
  };

  it("comes from the effective settings of the datacenter", async () => {
    expect(await defaultWith({ defaultStorageClass: "fast" })).toBe("fast");
    expect(apiGet).toHaveBeenCalledWith("/api/v1/tenants/t/datacenters/dc/effective");
    expect(await defaultWith({ defaultStorageClass: "fast", storageClasses: ["fast"] })).toBe(
      "fast"
    );
  });

  it("is none without a setting, or when the tenant cannot use it", async () => {
    expect(await defaultWith()).toBeNull();
    expect(await defaultWith({ storageClasses: ["fast"] })).toBeNull();
    expect(await defaultWith({ defaultStorageClass: "fast", storageClasses: ["slow"] })).toBeNull();
  });
});

describe("the choice of an administrator", () => {
  const classes = [{ name: "fast" }, { name: "slow" }];
  const names = (offered: string[], chosen = "") =>
    defaultClassOptions(classes, offered, chosen).map(({ value }) => value);

  it("offers the classes of the datacenter", () => {
    expect(names([])).toEqual(["", "fast", "slow"]);
    expect(names(["slow", "unknown"])).toEqual(["", "slow"]);
  });

  it("keeps showing a choice that no longer fits", () => {
    expect(names(["slow"], "fast")).toEqual(["", "slow", "fast"]);
  });
});

describe("local storage", () => {
  const storage = (name: string, shared?: boolean, providerType = "proxmox") => ({
    name,
    providerType,
    capabilities: { shared },
  });

  it("names each storage that only one server can reach", () => {
    expect(
      localStorages(
        [storage("local-lvm", false), storage("local-lvm", false), storage("ceph", true)],
        "PROXMOX"
      )
    ).toEqual(["local-lvm"]);
  });

  it("leaves out other providers and storage that says nothing", () => {
    expect(localStorages([storage("pool", false, "libvirt"), storage("nfs")], "PROXMOX")).toEqual(
      []
    );
  });
});
