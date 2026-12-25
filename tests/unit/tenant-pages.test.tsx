import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TenantAdministrationPage from "@/app/tenant/administration/page";
import TenantUsersPage from "@/app/tenant/users/page";

const state = vi.hoisted(() => ({ tenant: null as { id: string; name: string } | null }));

vi.mock("@/lib/tenant-context", () => ({
  useTenant: () => ({ activeTenant: state.tenant }),
  useTenantOptional: () => ({ activeTenant: state.tenant }),
}));

// The requests are covered by the integration tests. A static render runs no effects.
describe("tenant pages", () => {
  beforeEach(() => {
    state.tenant = null;
  });

  it("show nothing until the open tenant is known", () => {
    expect(renderToStaticMarkup(<TenantUsersPage />)).toBe("");
    expect(renderToStaticMarkup(<TenantAdministrationPage />)).toBe("");
  });

  it("show their content for the open tenant", () => {
    state.tenant = { id: "tenant-1", name: "Example" };

    expect(renderToStaticMarkup(<TenantUsersPage />)).toContain("Users");
    expect(renderToStaticMarkup(<TenantAdministrationPage />)).toContain("animate-spin");
  });
});
