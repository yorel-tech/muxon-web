import { afterEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPost } from "@/lib/api";
import {
  canFix,
  describeCause,
  describeCopies,
  describeFix,
  describeRule,
  fetchNoncompliantVms,
  fixVms,
  type NoncompliantVm,
} from "@/lib/noncompliant-vms";
import { describeRequester, type VmMove } from "@/lib/vm-moves";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const pve2 = { id: "n2", name: "pve2" };
const VM: NoncompliantVm = {
  vmId: "v1",
  vmName: "win",
  tenantId: "t",
  tenantName: "acme",
  node: { id: "n1", name: "pve1" },
  state: "NOT_COMPLIANT",
  rules: [],
  since: "2027-01-02T10:00:00Z",
  cause: "UNKNOWN",
  fix: { state: "NOW", reasons: [], targetNode: pve2, localDiskBytes: 1024 ** 3 },
};
const MOVE: VmMove = { id: "m", vmId: "v1", state: "RUNNING", createdAt: "2027-01-02T10:00:00Z" };

describe("what is wrong", () => {
  it("names the rule", () => {
    const rule = { name: "db", required: true };
    expect(describeRule({ ...rule, kind: "GROUP", groupRule: "APART" })).toContain("apart");
    expect(describeRule({ ...rule, kind: "GROUP", groupRule: "TOGETHER" })).toContain("together");
    expect(describeRule({ ...rule, kind: "POLICY" })).toBe("Policy “db”");
    expect(describeRule({ ...rule, kind: "CPU_TYPE" })).toContain("CPU type “db”");
  });

  it("names who moved the VM, where that is known", () => {
    const outside = { ...MOVE, cause: "OUTSIDE" as const, requestedBy: "ann@pam", fromNode: pve2 };
    expect(describeCause({ ...VM, cause: "MOVED_OUTSIDE", outsideMove: outside })).toBe(
      "Moved outside Muxon by ann@pam from pve2"
    );
    expect(describeCause({ ...VM, cause: "MOVED_OUTSIDE" })).toBe("Moved outside Muxon");
    expect(describeCause(VM)).toBe("Not known");
    expect(describeRequester(outside)).toBe("Outside Muxon (ann@pam)");
    expect(describeRequester({ cause: "OUTSIDE" })).toBe("Outside Muxon");
    expect(describeRequester({ requestedBy: "Bob" })).toBe("Bob");
  });
});

describe("fixing", () => {
  it("says where the VM goes, or why it cannot", () => {
    expect(describeFix(VM)).toBe("Move to pve2");
    expect(describeFix({ ...VM, fix: { ...VM.fix!, state: "WHEN_STOPPED" } })).toContain("stopped");
    const never = { ...VM, fix: { state: "NEVER" as const, reasons: ["It has a snapshot."] } };
    expect(describeFix(never)).toBe("It has a snapshot.");
    expect(canFix(never)).toBe(false);
    expect(describeCopies([VM, VM])).toContain("2 GB of local disk");
  });

  it("leaves a VM alone that is on its way or was not checked", () => {
    expect(canFix(VM)).toBe(true);
    expect(canFix({ ...VM, openMove: MOVE })).toBe(false);
    expect(
      describeFix({ ...VM, openMove: { ...MOVE, toNode: pve2, progressPercentage: 40 } })
    ).toBe("Moving to pve2, 40%");
    expect(canFix({ ...VM, fix: undefined })).toBe(false);
  });

  it("asks for ten at a time and names those that stay", async () => {
    vi.mocked(apiPost).mockImplementation(async (_path, body) => ({
      items: (body as { vmIds: string[] }).vmIds.map((vmId) =>
        vmId === "v11" ? { vmId, error: "Full." } : { vmId, move: MOVE }
      ),
    }));
    const vms = Array.from({ length: 12 }, (_, i) => ({ ...VM, vmId: `v${i}`, vmName: `vm-${i}` }));
    await expect(fixVms("dc", vms)).resolves.toEqual(["vm-11: Full."]);
    expect(apiPost).toHaveBeenCalledTimes(2);
  });

  it("asks the hypervisor only when told to", async () => {
    await fetchNoncompliantVms("dc");
    expect(apiGet).toHaveBeenCalledWith("/api/v1/datacenters/dc/noncompliant-vms?withFix=false");
  });
});
