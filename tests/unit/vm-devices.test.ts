import { describe, expect, it } from "vitest";
import { describeDevice, describeDisk, describeNic, deviceSlot } from "@/lib/vm-devices";

describe("deviceSlot", () => {
  it("is the position for a device that has no number yet", () => {
    expect(deviceSlot({ sizeMb: 1024 }, 2)).toBe(2);
    expect(deviceSlot({ sizeMb: 1024, slot: 0 }, 2)).toBe(0);
  });
});

describe("describeDisk", () => {
  it("names the size, the class, the boot disk and a change that is under way", () => {
    expect(describeDisk({ sizeMb: 20480 }, 0, "standard")).toBe("20 GB · standard · boot");
    expect(describeDisk({ sizeMb: 10240, storageClass: "fast", state: "adding" }, 1)).toBe(
      "10 GB · fast · adding…"
    );
  });

  it("says which disks of an adopted VM Muxon cannot change", () => {
    expect(describeDisk({ sizeMb: 1024, slot: 2, fixed: true }, 1)).toBe(
      "1 GB · managed on the hypervisor"
    );
  });
});

describe("describeDevice", () => {
  it("names the type, the kind and a change that is under way", () => {
    expect(describeDevice({ slot: 0, type: "l40s", kind: "PCI" })).toBe("l40s · PCI");
    expect(describeDevice({ slot: 0, type: "a5000-8gb", kind: "PCI", shared: true })).toBe(
      "a5000-8gb · PCI · shared"
    );
    expect(describeDevice({ slot: 1, type: "dongle", kind: "USB", state: "removing" })).toBe(
      "dongle · USB · removing…"
    );
  });
});

describe("describeNic", () => {
  it("shows the address, or how one is given", () => {
    expect(describeNic({ network: "lan", ip_allocation: "dhcp", isPrimary: true })).toBe(
      "lan · DHCP · primary"
    );
    expect(
      describeNic({ subnetId: "s1", macAddress: "aa:bb:cc:dd:ee:ff", state: "removing" })
    ).toBe("Subnet s1 · aa:bb:cc:dd:ee:ff · removing…");
    expect(describeNic({})).toBe("Default");
  });
});
