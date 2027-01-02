import { afterEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import {
  cancelMove,
  describeCopy,
  fetchDatacenterIdOfVm,
  fetchMoves,
  isMoveOpen,
  isMoving,
  moveVm,
  setMoveWhileRunning,
  suggestedTarget,
  type MoveTargets,
} from "@/lib/vm-moves";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const TARGETS: MoveTargets = {
  state: "NOW",
  reasons: [],
  localDiskBytes: 0,
  recommendedNodeId: "b",
  targets: [
    { node: { id: "a", name: "pve1" }, reasons: [], brokenPreferences: [] },
    { node: { id: "b", name: "pve2" }, reasons: [], brokenPreferences: [] },
  ],
};

describe("choosing a server", () => {
  it("starts with the recommended one", () => {
    expect(suggestedTarget(TARGETS)).toBe("b");
  });

  it("chooses none when nothing is recommended or it does not fit", () => {
    expect(suggestedTarget({ ...TARGETS, recommendedNodeId: null })).toBe("");
    const [a, b] = TARGETS.targets;
    expect(suggestedTarget({ ...TARGETS, targets: [a, { ...b, reasons: ["Full"] }] })).toBe("");
  });

  it("says what is copied", () => {
    expect(describeCopy(0)).toContain("shared storage");
    expect(describeCopy(20 * 1024 ** 3)).toContain("20 GB of local disk");
  });
});

describe("states", () => {
  it("knows which moves can be cancelled", () => {
    expect(isMoveOpen({ state: "WAITING" })).toBe(true);
    expect(isMoveOpen({ state: "RUNNING" })).toBe(true);
    expect(isMoveOpen({ state: "FAILED" })).toBe(false);
  });

  it("knows when a VM is moving", () => {
    expect(isMoving({ current_task: { jobType: "VM_MIGRATE" } })).toBe(true);
    expect(isMoving({ current_task: { jobType: "VM_STOP" } })).toBe(false);
    expect(isMoving({})).toBe(false);
  });
});

describe("requests", () => {
  it("finds the datacenter through the access of the tenant", async () => {
    vi.mocked(apiGet).mockResolvedValue({
      items: [
        { id: "g1", datacenter: { id: "dc1" } },
        { id: "g2", datacenterId: "dc2" },
      ],
    });
    await expect(fetchDatacenterIdOfVm("t", { tenant_datacenter_grant_id: "g2" })).resolves.toBe(
      "dc2"
    );
    await expect(fetchDatacenterIdOfVm("t", { tenant_datacenter_grant_id: "x" })).rejects.toThrow(
      "no access"
    );
  });

  it("asks for, lists and cancels moves, and sets the mark", async () => {
    vi.mocked(apiGet).mockResolvedValue({});
    await expect(fetchMoves("dc")).resolves.toEqual([]);
    const move = { vmId: "v", targetNodeId: "n", when: "NOW" as const };
    await moveVm("dc", move);
    expect(apiPost).toHaveBeenLastCalledWith("/api/v1/datacenters/dc/vm-moves", move);
    await cancelMove("dc", "m");
    expect(apiPost).toHaveBeenLastCalledWith("/api/v1/datacenters/dc/vm-moves/m/cancel");
    await setMoveWhileRunning("t", "v", false);
    expect(apiPatch).toHaveBeenLastCalledWith("/api/v1/tenants/t/vms/v", {
      moveWhileRunning: false,
    });
  });
});
