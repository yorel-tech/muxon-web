import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { ACTIVE_LICENSE, expect, test, type Core } from "./console";

const PRICES = {
  effectiveFrom: "2026-01-01",
  currency: "EUR",
  cpuPrice: 5,
  memoryGbPrice: 2,
  storageGbPrice: 0.02,
  floatingIpPrice: 3,
  sizePrices: [],
  storageClassPrices: [],
  chargeStoppedCompute: false,
};

const addPrices = (core: Core) => core.post("/api/v1/price-lists", PRICES);

test.beforeEach(({ core }) => core.reset({ license: ACTIVE_LICENSE }));

test("shows no costs in Core", async ({ page, core }) => {
  await core.reset();
  await page.goto("/tenant/vms");
  await expect(page.getByRole("link", { name: "Stacks", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Costs", exact: true })).toHaveCount(0);

  await page.goto("/system/datacenters");
  await expect(page.getByRole("link", { name: "Datacenters", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Price lists", exact: true })).toHaveCount(0);
});

test("adds a price list, and shows why one was refused", async ({ page, core }) => {
  await page.goto("/system/price-lists");
  await expect(page.getByText("No price list yet")).toBeVisible();
  await page.getByRole("button", { name: "New price list" }).click();
  await page.getByLabel("Applies from").fill("2019-01-01");
  await page.getByLabel("Currency").fill("eur");
  await page.getByLabel("Per CPU", { exact: true }).fill("5");
  await page.getByLabel("Per GB of memory", { exact: true }).fill("2");
  await page.getByLabel("Per GB of storage", { exact: true }).fill("0.0125");
  await page.getByLabel("Per floating IP", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Add price list" }).click();
  await expect(page.getByText("A new price list cannot start in the past")).toBeVisible();

  await page.getByLabel("Applies from").fill("2026-01-01");
  await page.getByRole("button", { name: "Add price list" }).click();
  await expect(page.getByRole("row", { name: /Jan.*2026.*Current.*0\.0125/ })).toBeVisible();
  expect(await core.lastBody("POST", "/price-lists")).toMatchObject({
    effectiveFrom: "2026-01-01",
    currency: "EUR",
    storageGbPrice: 0.0125,
    chargeStoppedCompute: false,
  });
});

test("reports all tenants, then one, and downloads what is shown", async ({ page, core }) => {
  await addPrices(core);
  const acme = await core.post("/api/v1/tenants", { name: "acme" });
  const other = await core.post("/api/v1/tenants", { name: "other" });
  await core.post(`/api/v1/tenants/${acme.id}/vms`, { name: "web-1" });
  await core.post(`/api/v1/tenants/${other.id}/vms`, { name: "db-1" });
  await page.goto("/system/costs");
  await expect(page.getByRole("row", { name: /other.*€30\.00/ })).toBeVisible();
  await expect(page.getByText("€60.00")).toBeVisible();

  await page.getByRole("cell", { name: "acme" }).click();
  await expect(page.getByRole("row", { name: /web-1.*€30\.00/ })).toBeVisible();
  await expect(page.getByText("db-1")).toHaveCount(0);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^muxon-costs-\d{4}-\d{2}\.csv$/);
  expect(await readFile(await download.path(), "utf8")).toBe("VM,Total\nweb-1,30");
});

test("shows a tenant its own VMs, and says when there are no prices", async ({ page, core }) => {
  await core.create("/vms", { name: "web-1" });
  const other = await core.post("/api/v1/tenants", { name: "other" });
  await core.post(`/api/v1/tenants/${other.id}/vms`, { name: "db-1" });
  await page.goto("/tenant/costs");
  await expect(page.getByRole("row", { name: /web-1/ })).toBeVisible();
  await expect(page.getByText("db-1")).toHaveCount(0);
  await expect(page.getByText("No price list applied in this month")).toBeVisible();
});

test("estimates a new VM", async ({ page, core }) => {
  await addPrices(core);
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  // Name, then the source, then the size.
  for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/^€\d+\.\d\d \/ month$/)).toBeVisible();
});

test("shows what a plugin says about a new VM", async ({ page, core }) => {
  await addPrices(core);
  await core.post("/test/plugin-says", {
    outcome: "REFUSED",
    code: "NO_CREDIT",
    reasons: ["The tenant has no credit left"],
    notes: [{ label: "This month", text: "€120 of €100", level: "WARNING" }],
  });
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByText("This would be refused")).toBeVisible();
  await expect(page.getByText("The tenant has no credit left")).toBeVisible();
  await expect(page.getByText("€120 of €100")).toBeVisible();
  expect(await core.lastBody("POST", "/request-previews")).toMatchObject({
    tenantDatacenterGrantId: "grant-1",
    vms: [{ name: "web-1" }],
  });
});

test("says that a new VM needs approval when only a plugin holds it", async ({ page, core }) => {
  await addPrices(core);
  await core.post("/test/plugin-says", {
    outcome: "HELD",
    approver: "PLATFORM",
    reasons: ["This goes over the budget"],
    notes: [],
  });
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByText("This goes over the budget")).toBeVisible();
});

test("says when a request could not be checked, and still allows it", async ({ page, core }) => {
  await addPrices(core);
  await page.route("**/request-previews", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByText("could not check what would happen")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
});

test.describe("deploying a blueprint", () => {
  const openForm = async (page: Page, core: Core): Promise<Locator> => {
    const input = { required: true, secret: false, options: [] };
    await core.create("/blueprints", {
      name: "web-shop",
      definition: "",
      inputs: [
        { ...input, name: "servers", type: "integer", title: "Web servers" },
        { ...input, name: "password", type: "string", title: "Password", secret: true },
      ],
    });
    await page.goto("/tenant/blueprints");
    await page.getByRole("button", { name: "Deploy" }).click();
    return page.getByLabel("Web servers");
  };

  test("estimates all its VMs without sending the password", async ({ page, core }) => {
    await addPrices(core);
    const servers = await openForm(page, core);
    await expect(servers).toBeVisible();
    await expect(page.getByText("Estimated cost")).toHaveCount(0);

    await page.getByLabel("Password").first().fill("not-for-estimates");
    await servers.fill("3");
    await expect(page.getByText("Estimated cost of 3 VMs")).toBeVisible();
    await expect(page.getByText("€75.00 / month")).toBeVisible();
    expect(await core.lastBody("POST", "/cost-estimates")).toEqual({
      tenantDatacenterGrantId: "grant-1",
      inputs: { servers: 3 },
    });
  });

  test("can be done without prices", async ({ page, core }) => {
    const servers = await openForm(page, core);
    await servers.fill("3");
    await page.getByLabel("Password").first().fill("secret");
    await page.getByLabel("Stack name").fill("shop");
    await expect.poll(() => core.lastBody("POST", "/cost-estimates")).toBeTruthy();
    await expect(page.getByText("Estimated cost")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Deploy" }).last()).toBeEnabled();
  });
});
