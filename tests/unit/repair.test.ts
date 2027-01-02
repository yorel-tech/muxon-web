import { afterEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPut } from "@/lib/api";
import {
  describeRepair,
  fetchRepair,
  pauseEnd,
  saveRepair,
  settingsOf,
  type RepairStatus,
} from "@/lib/repair";
import { describeRequester } from "@/lib/vm-moves";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPut: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const STATUS: RepairStatus = {
  automatic: true,
  preferences: false,
  copyLocalDisks: false,
  pausedUntil: null,
  state: "ON",
};
const time = (value: string) => `<${value}>`;

describe("automatic repair", () => {
  it("says what Muxon does by itself, and why not", () => {
    expect(describeRepair(STATUS, time)).toContain("local disks are left to you");
    const all = describeRepair({ ...STATUS, preferences: true, copyLocalDisks: true }, time);
    expect(all).toContain("when possible count too");
    expect(all).toContain("local disks are copied");
    expect(describeRepair({ ...STATUS, state: "OFF" }, time)).toContain("only when you choose Fix");
    expect(describeRepair({ ...STATUS, state: "PAUSED", pausedUntil: "t" }, time)).toContain(
      "Paused until <t>"
    );
    expect(describeRepair({ ...STATUS, state: "STOPPED_AFTER_FAILURES" }, time)).toContain(
      "failed"
    );
    expect(describeRepair({ ...STATUS, state: "LICENSE" }, time)).toContain("license");
  });

  it("works out when a pause ends", () => {
    const now = new Date("2027-01-02T10:00:00Z");
    expect(pauseEnd("2", null, now)).toBe("2027-01-02T12:00:00.000Z");
    expect(pauseEnd("keep", "2027-01-03T00:00:00Z", now)).toBe("2027-01-03T00:00:00Z");
    expect(pauseEnd("", "2027-01-03T00:00:00Z", now)).toBeNull();
  });

  it("reads and saves the settings without the state", async () => {
    await fetchRepair("dc");
    await saveRepair("dc", settingsOf(STATUS));
    expect(apiGet).toHaveBeenCalledWith("/api/v1/datacenters/dc/repair");
    expect(apiPut).toHaveBeenCalledWith("/api/v1/datacenters/dc/repair", {
      automatic: true,
      preferences: false,
      copyLocalDisks: false,
      pausedUntil: null,
    });
  });

  it("names Muxon as who moved a repaired VM", () => {
    expect(describeRequester({ cause: "REPAIR", requestedBy: null })).toBe(
      "Muxon (automatic repair)"
    );
  });
});
