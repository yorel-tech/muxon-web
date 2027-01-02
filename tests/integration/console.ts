import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import type { EnterpriseLicense } from "@/lib/license";
import type { SystemInstances } from "@/lib/servers";
import { API_PORT, OIDC } from "./settings";

export const TENANT = "tenant-1";
const CORE = `http://localhost:${API_PORT}`;

/** Resetting Core with a license turns it into Enterprise. */
export const ACTIVE_LICENSE: EnterpriseLicense = {
  state: "ACTIVE",
  readOnly: false,
  problem: null,
  licenseId: "L-1",
  customer: "Example GmbH",
  edition: "enterprise",
  socketsLicensed: 8,
  socketsUsed: 3,
  issuedOn: "2026-01-01",
  expiresOn: "2099-12-31",
  graceEndsAt: null,
  uploadedAt: "2026-01-02T10:00:00Z",
  uploadedBy: "admin",
  nodes: [
    { name: "pve-1", provider: "Main site", sockets: 2 },
    { name: "kvm-1", provider: "Lab", sockets: null },
  ],
};

/** The stand-in for Core, to set up what a test needs and to see what the console asked for. */
export class Core {
  constructor(private readonly request: APIRequestContext) {}

  async reset(
    options: {
      readOnly?: boolean;
      denied?: string[];
      license?: EnterpriseLicense;
      /** Of the datacenter. There are three otherwise. */
      servers?: number;
      /** The mapping of a USB device that is not plugged in. */
      unplugged?: string;
      /** Adds a card that the servers have split, in two mappings. */
      sharedGpu?: boolean;
      instances?: SystemInstances;
    } = {}
  ) {
    await this.request.post(`${CORE}/test/reset`, { data: options });
  }

  /** Creates something in the open tenant. */
  async create(path: string, data: object = {}): Promise<{ id: string }> {
    return this.post(`/api/v1/tenants/${TENANT}${path}`, data);
  }

  async post(path: string, data: object): Promise<{ id: string }> {
    const response = await this.request.post(`${CORE}${path}`, { data });
    expect(response.ok()).toBe(true);
    return response.json();
  }

  async put(path: string, data: object): Promise<void> {
    const response = await this.request.put(`${CORE}${path}`, { data });
    expect(response.ok()).toBe(true);
  }

  /** Changes a VM, also in ways that only Core can. */
  async patchVm(id: string, data: object): Promise<void> {
    const response = await this.request.patch(`${CORE}/api/v1/tenants/${TENANT}/vms/${id}`, {
      data,
    });
    expect(response.ok()).toBe(true);
  }

  /** Changes the access of the tenant to the datacenter. */
  async patchGrant(data: object): Promise<void> {
    const response = await this.request.patch(`${CORE}/api/v1/tenants/${TENANT}/datacenters/dc-1`, {
      data,
    });
    expect(response.ok()).toBe(true);
  }

  /** The body of the last request of this kind that Core got. */
  async lastBody(method: string, pathEnd: string): Promise<unknown> {
    return (await this.requests(method, pathEnd)).at(-1)?.body;
  }

  /** How many requests of this kind Core got. */
  async count(method: string, pathEnd: string): Promise<number> {
    return (await this.requests(method, pathEnd)).length;
  }

  private async requests(method: string, pathEnd: string) {
    const all: { method: string; path: string; body: unknown }[] = await (
      await this.request.get(`${CORE}/test/requests`)
    ).json();
    return all.filter((item) => item.method === method && item.path.endsWith(pathEnd));
  }
}

export const test = base.extend<{ core: Core }>({
  core: async ({ request }, use) => {
    const core = new Core(request);
    await core.reset();
    await use(core);
  },
  page: async ({ page }, use) => {
    await page.addInitScript(
      ({ key, tenant }) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            access_token: "test",
            token_type: "Bearer",
            scope: "openid",
            expires_at: 4102444800,
            profile: { sub: "user-1", name: "Test User", roles: ["system:admin"] },
          })
        );
        localStorage.setItem("tenantList", JSON.stringify([{ id: tenant, name: "Example" }]));
        localStorage.setItem("activeTenantId", tenant);
      },
      { key: `oidc.user:${OIDC.authority}:${OIDC.clientId}`, tenant: TENANT }
    );
    await use(page);
  },
});

/** Picks an entry from the menu of a row. */
export async function rowAction(page: Page, row: string, action: string) {
  await page.getByTitle(`Actions for ${row}`, { exact: true }).click();
  // The menu comes after the page, which can have a button with the same name.
  await page.getByRole("button", { name: action, exact: true }).last().click();
}

export { expect };
