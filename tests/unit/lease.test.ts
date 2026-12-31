import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExpiryNotice } from "@/components/vm/ExpiryNotice";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  applyLeaseRules,
  expiryLabel,
  fetchLeaseRules,
  fetchOwnLeaseRules,
  isExpiringSoon,
  newExpiryHint,
  removeExpiry,
  renewalForecast,
  saveLeaseRules,
  setExpiry,
  stackPath,
  toDateTimeInput,
  vmPath,
} from "@/lib/lease";
import type { Lease } from "@/types/vm";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
}));

const NOW = new Date("2026-12-25T12:00:00Z");
const HOUR = 60 * 60 * 1000;

function lease(hours: number, values: Partial<Lease> = {}): Lease {
  return {
    expiresAt: new Date(NOW.getTime() + hours * HOUR).toISOString(),
    expired: hours <= 0,
    source: "VM",
    renewals: 0,
    ...values,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

describe("when a VM expires", () => {
  it.each([
    [-1, "Expired"],
    [0.5, "Expires within an hour"],
    [1, "Expires in 1 hour"],
    [47, "Expires in 47 hours"],
    [48, "Expires in 2 days"],
    [24 * 30, "Expires in 30 days"],
  ])("%d hours from now is %s", (hours, label) => {
    expect(expiryLabel(lease(hours))).toBe(label);
  });

  it("is soon from a week before", () => {
    expect(isExpiringSoon(lease(24 * 7))).toBe(true);
    expect(isExpiringSoon(lease(24 * 7 + 1))).toBe(false);
    expect(isExpiringSoon(lease(-1))).toBe(false);
  });

  it("keeps the moment when it goes through the date field", () => {
    expect(new Date(toDateTimeInput(NOW)).getTime()).toBe(NOW.getTime());
  });
});

describe("the notice", () => {
  const notice = (value: Lease, kind: "VM" | "STACK" = "VM") =>
    renderToStaticMarkup(createElement(ExpiryNotice, { lease: value, kind }));

  it("is only there when it matters", () => {
    expect(notice(lease(24 * 30))).toBe("");
    expect(notice(lease(24))).toContain("Then the VM is stopped.");
    expect(notice(lease(24))).not.toContain("deleted");
  });

  it("says what is deleted and whose date it is", () => {
    const deletesAt = lease(48).expiresAt;
    expect(notice(lease(-1, { deletesAt }))).toContain("It is deleted on");
    expect(notice(lease(24, { source: "STACK" }))).toContain("The stack of this VM expires");
    expect(notice(lease(-1, { source: "STACK", deletesAt }), "STACK")).toContain(
      "its VMs are kept stopped. They are deleted on"
    );
  });
});

describe("the hint of a new date", () => {
  it("follows the rules of the tenant", () => {
    expect(newExpiryHint("VM", null)).toContain("Leave empty for a VM that does not expire.");
    expect(newExpiryHint("STACK", {})).toContain("Leave empty for a stack that does not expire.");
    expect(newExpiryHint("VM", { maxDays: 30 })).toContain("expires after 30 days");
    expect(newExpiryHint("VM", { defaultDays: 7, maxDays: 30 })).toContain("after 7 days");
  });
});

describe("renewals that need approval", () => {
  const lease = {
    expiresAt: "2026-12-30T12:00:00Z",
    expired: false,
    source: "VM" as const,
    renewals: 1,
  };
  const later = new Date("2027-01-30T12:00:00Z");
  const needed = (rules: object | null, next = later, of: typeof lease | null = lease) =>
    renewalForecast(of, next, rules).needed;

  it("needs approval once the free renewals are used up", () => {
    expect(needed({ renewalsWithoutApproval: 1 })).toBe(true);
    expect(needed({ renewalsWithoutApproval: 2 })).toBe(false);
    expect(renewalForecast(lease, later, { renewalsWithoutApproval: 1 })).toMatchObject({
      approver: "TENANT",
      reasons: ["The date can be moved later 1 time without approval"],
    });
  });

  it("does not need approval without a rule, for an earlier date or for a first date", () => {
    expect(needed(null)).toBe(false);
    expect(needed({ maxRenewals: 3 })).toBe(false);
    expect(needed({ renewalsWithoutApproval: 0 }, new Date("2026-12-26T12:00:00Z"))).toBe(false);
    expect(needed({ renewalsWithoutApproval: 0 }, later, null)).toBe(false);
  });
});

describe("the lease API", () => {
  it("sets and removes the date of a VM and a stack", async () => {
    await setExpiry(vmPath("t", "v"), NOW);
    await removeExpiry(stackPath("t", "d", "s"));
    expect(apiPut).toHaveBeenCalledWith("/api/v1/tenants/t/vms/v/lease", {
      expiresAt: "2026-12-25T12:00:00.000Z",
    });
    expect(apiDelete).toHaveBeenCalledWith("/api/v1/tenants/t/datacenters/d/stacks/s/lease");
  });

  it("reads, saves and applies the rules", async () => {
    await fetchOwnLeaseRules("t");
    await fetchLeaseRules("t");
    await saveLeaseRules("t", { maxDays: 30 });
    await applyLeaseRules("t");
    expect(apiGet).toHaveBeenNthCalledWith(1, "/api/v1/tenants/t/lease-rules");
    expect(apiGet).toHaveBeenNthCalledWith(2, "/api/v1/lease-rules/t");
    expect(apiPut).toHaveBeenCalledWith("/api/v1/lease-rules/t", { maxDays: 30 });
    expect(apiPost).toHaveBeenCalledWith("/api/v1/lease-rules/t/apply");
  });
});
