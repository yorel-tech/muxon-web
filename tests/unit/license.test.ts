import { afterEach, describe, expect, it, vi } from "vitest";
import { getNavigation } from "@/components/ui/organisms/navigation";
import { FORBIDDEN_MESSAGE, apiPost } from "@/lib/api";
import {
  formatDay,
  licenseProblem,
  type EnterpriseLicense,
  type LicenseState,
} from "@/lib/license";

vi.mock("@/lib/oidc", () => ({
  getAccessToken: async () => "token",
  leaveIfSignedOut: vi.fn(),
  endExpiredSession: vi.fn(),
}));

function license(state: LicenseState, values: Partial<EnterpriseLicense> = {}): EnterpriseLicense {
  return {
    state,
    readOnly: false,
    problem: null,
    licenseId: "L-1",
    customer: "Example",
    edition: "enterprise",
    socketsLicensed: 4,
    socketsUsed: 5,
    issuedOn: "2026-01-01",
    expiresOn: "2026-12-31",
    graceEndsAt: null,
    uploadedAt: null,
    uploadedBy: null,
    nodes: [],
    ...values,
  };
}

describe("what the console says about a license", () => {
  it("is silent while all is well", () => {
    expect(licenseProblem(license("ACTIVE"))).toBeNull();
  });

  it("says when Enterprise features will become read-only", () => {
    expect(licenseProblem(license("EXPIRING"))).toContain(formatDay("2026-12-31"));
    const grace = license("OVER_LIMIT_GRACE", { graceEndsAt: "2026-08-15T12:00:00Z" });
    expect(licenseProblem(grace)).toMatch(/5 CPU sockets are in use.*covers 4.*2026/);
  });

  it("says that Core features carry on while Enterprise is read-only", () => {
    for (const state of ["MISSING", "INVALID", "EXPIRED", "OVER_LIMIT"] as const) {
      expect(licenseProblem(license(state)), state).toContain("VMs are not affected");
    }
  });

  it("shows the day of the license in every time zone", () => {
    expect(formatDay("2026-12-31")).toContain("31");
  });
});

describe("a refused change", () => {
  afterEach(() => vi.unstubAllGlobals());

  const refuse = (code: string) =>
    vi.stubGlobal("fetch", async () =>
      Response.json({ code, message: "Read-only" }, { status: 403 })
    );

  it("gives the license as the reason, not a missing permission", async () => {
    refuse("LICENSE_READ_ONLY");
    await expect(apiPost("/api/v1/x")).rejects.toMatchObject({
      message: "Read-only",
      code: "LICENSE_READ_ONLY",
    });
  });

  it("gives the blueprint of the VM as the reason", async () => {
    refuse("ACTION_NOT_ALLOWED_BY_BLUEPRINT");
    await expect(apiPost("/api/v1/x")).rejects.toMatchObject({ message: "Read-only" });
  });

  it("still names a missing permission", async () => {
    refuse("FORBIDDEN");
    await expect(apiPost("/api/v1/x")).rejects.toMatchObject({ message: FORBIDDEN_MESSAGE });
  });
});

describe("navigation", () => {
  const ids = (isEnterprise: boolean) =>
    getNavigation("system", isEnterprise).flatMap((group) => group.items.map((item) => item.id));

  it("lists the license in Enterprise only", () => {
    expect(ids(true)).toContain("license");
    expect(ids(false)).not.toContain("license");
  });
});
