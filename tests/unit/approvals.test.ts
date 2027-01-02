import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  approveRequest,
  cancelRequest,
  countAwaiting,
  deleteApprovalRule,
  describeChange,
  describeRequest,
  describeRule,
  fetchApprovalRules,
  fetchRequests,
  rejectRequest,
  requestsPath,
  saveApprovalRule,
  toRuleForm,
  toRuleInput,
  type ApprovalRequest,
  type ApprovalRule,
} from "@/lib/approvals";

vi.mock("@/lib/api", () => ({
  apiDelete: vi.fn(),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
}));

const RULE: ApprovalRule = {
  id: "r",
  tenantId: "t",
  name: "Large VMs",
  approver: "PLATFORM",
  maxCpus: null,
  maxMemoryMb: null,
  maxStorageGb: null,
  templates: [],
  maxMonthlyCost: null,
};
const REQUEST = {
  kind: "VM_CREATE",
  targetName: "web-1",
  vms: [{ name: "web-1", after: { cpus: 1, memoryMb: 512, storageMb: 20480 } }],
} as unknown as ApprovalRequest;

beforeEach(() => vi.clearAllMocks());

describe("API paths", () => {
  it("asks for the requests of a tenant or of all tenants", async () => {
    expect(requestsPath(null)).toBe("/api/v1/approval-requests");
    await fetchRequests(requestsPath("t"), { status: "WAITING", mine: true });
    expect(apiGet).toHaveBeenLastCalledWith(
      "/api/v1/tenants/t/approval-requests?size=200&status=WAITING&mine=true"
    );
    await fetchRequests("/p", { status: "" });
    expect(apiGet).toHaveBeenLastCalledWith("/p?size=200");
  });

  it("counts only what the user can decide", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ items: [], total: 3 });
    expect(await countAwaiting("/p")).toBe(3);
    expect(apiGet).toHaveBeenLastCalledWith("/p?awaitingMe=true&size=1");
  });

  it("decides, and passes a refusal on", async () => {
    await approveRequest("/p", "1");
    expect(apiPost).toHaveBeenLastCalledWith("/p/1/approve", undefined);
    await rejectRequest("/p", "1", "Too large");
    expect(apiPost).toHaveBeenLastCalledWith("/p/1/reject", { reason: "Too large" });
    vi.mocked(apiPost).mockRejectedValueOnce(new Error("No longer waits"));
    await expect(cancelRequest("/p", "1")).rejects.toThrow("No longer waits");
    expect(apiPost).toHaveBeenLastCalledWith("/p/1/cancel", undefined);
  });

  it("adds, replaces and deletes rules", async () => {
    const input = { tenantId: "t" } as never;
    await fetchApprovalRules("t");
    expect(apiGet).toHaveBeenLastCalledWith("/api/v1/approval-rules?tenantId=t");
    await saveApprovalRule(input);
    expect(apiPost).toHaveBeenLastCalledWith("/api/v1/approval-rules", input);
    await saveApprovalRule(input, "r");
    expect(apiPut).toHaveBeenLastCalledWith("/api/v1/approval-rules/r", input);
    await deleteApprovalRule("r");
    expect(apiDelete).toHaveBeenLastCalledWith("/api/v1/approval-rules/r");
  });
});

describe("rules in words", () => {
  it("names every condition", () => {
    expect(
      describeRule({
        ...RULE,
        maxCpus: 8,
        maxMemoryMb: 32768,
        maxStorageGb: 500,
        templates: [{ id: "a", name: "Windows" }, { id: "b" }],
        maxMonthlyCost: 200,
        currency: "EUR",
      })
    ).toBe(
      "VMs with more than 8 vCPUs, more than 32 GB of memory or more than 500 GB of storage; " +
        "new VMs from Windows or a deleted template; requests that cost more than €200.00 per month"
    );
  });

  it("names published blueprints", () => {
    const blueprints = [
      { id: "a", name: "web-shop", owner: "PLATFORM" as const },
      { id: "b", name: "lamp", owner: "TENANT" as const },
    ];
    expect(describeRule({ ...RULE, blueprints })).toBe(
      "Stacks from the blueprint web-shop or lamp"
    );
  });

  it("treats 0 as a limit", () => {
    expect(describeRule({ ...RULE, maxCpus: 0 })).toBe("VMs with more than 0 vCPUs");
  });
});

describe("requests in words", () => {
  it("says what is asked for", () => {
    expect(describeRequest(REQUEST)).toBe("New VM web-1");
    expect(describeRequest({ kind: "STACK_LEASE_RENEW", targetName: "shop" })).toBe(
      "Later expiry date for stack shop"
    );
  });

  it("says that a VM gets a device, which changes no size", () => {
    const size = { cpus: 1, memoryMb: 512, storageMb: 0 };
    const request = {
      ...REQUEST,
      kind: "VM_DEVICE_ADD" as const,
      vms: [{ name: "web-1", before: size, after: size }],
    };
    expect(describeRequest(request)).toBe("New device for web-1");
    expect(describeChange(request)).toBe("One more device");
  });

  it("says what is new in a version of a blueprint", () => {
    const publication = { owner: "PLATFORM" as const, notes: "More replicas" };
    const request = { ...REQUEST, kind: "BLUEPRINT_PUBLISH" as const, targetName: "shop", vms: [] };
    expect(describeRequest(request)).toBe("New version of blueprint shop");
    expect(describeChange({ ...request, publication })).toBe("More replicas");
    expect(describeChange({ ...request, publication: { owner: "TENANT" } })).toBe("—");
  });

  it("shows the size, or what changes about it", () => {
    expect(describeChange(REQUEST)).toBe("1 vCPU, 512 MB memory, 20 GB storage");
    const before = { cpus: 1, memoryMb: 512, storageMb: 20480 };
    const after = { cpus: 4, memoryMb: 512, storageMb: 40960 };
    expect(describeChange({ ...REQUEST, vms: [{ name: "web-1", before, after }] })).toBe(
      "1 to 4 vCPUs, 20 GB to 40 GB storage"
    );
    expect(describeChange({ ...REQUEST, vms: [...REQUEST.vms, ...REQUEST.vms] })).toBe("2 VMs");
  });
});

describe("the form of a rule", () => {
  const form = { ...toRuleForm(null), name: " Large " };

  it("keeps a rule as it is, without deleted templates", () => {
    const rule = {
      ...RULE,
      maxMemoryMb: 1536,
      maxMonthlyCost: 0,
      templates: [{ id: "a", name: "Windows" }, { id: "gone" }],
      blueprints: [{ id: "b", name: "web-shop", owner: "TENANT" as const }],
    };
    expect(toRuleInput("t", toRuleForm(rule))).toEqual({
      tenantId: "t",
      name: "Large VMs",
      approver: "PLATFORM",
      maxCpus: null,
      maxMemoryMb: 1536,
      maxStorageGb: null,
      templateIds: ["a"],
      blueprintIds: ["b"],
      maxMonthlyCost: 0,
    });
  });

  it("says what is wrong", () => {
    expect(toRuleInput("t", { ...form, name: " " })).toContain("name");
    expect(toRuleInput("t", form)).toContain("at least one");
    expect(toRuleInput("t", { ...form, cpus: "-1" })).toContain("0 or more");
    expect(toRuleInput("t", { ...form, monthlyCost: "x" })).toContain("0 or more");
    expect(toRuleInput("t", { ...form, storageGb: "1.5" })).toContain("whole");
    expect(toRuleInput("t", { ...form, blueprintIds: ["b"] })).toMatchObject({ name: "Large" });
    expect(toRuleInput("t", { ...form, cpus: "0" })).toMatchObject({ name: "Large", maxCpus: 0 });
  });
});
