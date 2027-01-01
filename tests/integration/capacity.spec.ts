import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, TENANT, expect, test } from "./console";

const DC = "/api/v1/datacenters/dc-1";
const GRANT = `/api/v1/tenants/${TENANT}/datacenters/dc-1`;
const VM = {
  name: "web-1",
  tenant_datacenter_grant_id: "grant-1",
  spec: { compute: { cpus: 4, memorySizeMb: 8192 }, storage: { disks: [{ sizeMb: 20480 }] } },
};

const openTab = (page: Page, name: string | RegExp) =>
  page
    .getByRole("tab", { name })
    .or(page.getByRole("main").getByRole("button", { name, exact: typeof name === "string" }))
    .first()
    .click();
const openCapacity = async (page: Page) => {
  await page.goto("/system/datacenters/dc-1");
  await openTab(page, "Capacity");
};
const openLimits = async (page: Page) => {
  await page.goto(`/system/tenants/${TENANT}`);
  await openTab(page, /^Datacenters/);
  await page.getByTitle("Actions", { exact: true }).click();
  await page.getByRole("button", { name: "Edit limits" }).click();
};
const createVm = async (page: Page, fill?: () => Promise<void>) => {
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("db-1");
  const next = page.getByRole("button", { name: "Next" });
  await next.click();
  await next.click();
  await fill?.();
  for (let step = 2; step < 6; step++) await next.click();
  await page.getByRole("button", { name: "Create VM" }).last().click();
};

test.describe("in Core", () => {
  test("an administrator turns memory overcommit off", async ({ page, core }) => {
    await core.create("/vms", VM);
    await core.patchGrant({ limits: { maxMemoryGb: 300 } });
    await openCapacity(page);
    const memory = page.getByRole("region", { name: "Memory" });
    await expect(memory).toContainText("240 GB");
    await expect(memory).toContainText("The limits of tenants add up to more than the servers");
    await expect(memory).not.toContainText("guaranteed");

    await page.getByRole("button", { name: "Edit capacity" }).click();
    await expect(page.getByLabel("Memory ratio")).toHaveCount(0);
    await expect(page.getByLabel("Spare servers")).toHaveCount(0);
    await page.getByRole("checkbox").uncheck();
    await page.getByLabel("Memory that each server keeps (MB)").fill("4096");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Not allowed")).toBeVisible();
    await expect(page.getByText("4 GB")).toBeVisible();
    expect(await core.lastBody("PUT", "/dc-1/settings")).toMatchObject({
      providerType: "PROXMOX",
      memoryOvercommitAllowed: false,
      hostMemoryMb: 4096,
    });
    expect(await core.count("GET", "/capacity-policy")).toBe(0);
  });

  test("a limit above the hardware gives a warning and can be saved", async ({ page, core }) => {
    await openLimits(page);
    await expect(
      page.getByText("The limits of other tenants leave 240 GB of 240 GB.")
    ).toBeVisible();
    await expect(page.getByLabel("Guaranteed memory (%)")).toHaveCount(0);
    await page.getByLabel("Max memory (GB)").fill("250");
    await expect(page.getByText("The limits of all tenants are then 250 GB")).toBeVisible();
    await page.getByRole("button", { name: "Save limits" }).click();
    await expect(page.getByLabel("Max memory (GB)")).toHaveCount(0);
    expect(await core.lastBody("PATCH", "/dc-1")).toMatchObject({ limits: { maxMemoryGb: 250 } });
    expect(await core.count("PUT", "/guarantee")).toBe(0);
  });

  test("a VM that has no room keeps the form open", async ({ page, core }) => {
    await core.put(`${DC}/settings`, { memoryOvercommitAllowed: false });
    await core.create("/vms", {
      ...VM,
      spec: { compute: { cpus: 4, memorySizeMb: 239 * 1024 } },
    });
    await createVm(page);
    await expect(page.getByText("no room for a VM with 2 GB of memory")).toBeVisible();
    await expect(page.getByLabel("Guaranteed CPUs (optional)")).toHaveCount(0);
  });

  test("a new datacenter does not allow overcommit unless asked", async ({ page }) => {
    await page.goto("/system/datacenters");
    await page.getByRole("button", { name: "Add Datacenter" }).click();
    await expect(page.getByText("Allow memory overcommit")).toBeVisible();
    await expect(
      page.getByRole("dialog").or(page.locator("body")).getByRole("checkbox").last()
    ).not.toBeChecked();
  });
});

test.describe("in Enterprise", () => {
  test.beforeEach(({ core }) => core.reset({ license: ACTIVE_LICENSE }));

  test("an administrator sets ratios and a spare server", async ({ page, core }) => {
    await openCapacity(page);
    await page.getByRole("button", { name: "Edit capacity" }).click();
    await page.getByLabel("Memory ratio").fill("3");
    await expect(page.getByText("only if the guest systems of all VMs")).toBeVisible();
    await page.getByLabel("CPU ratio").fill("4");
    await page.getByLabel("Spare servers").fill("1");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("The memory ratio is between 1 and 2.")).toBeVisible();

    await page.getByRole("checkbox").uncheck();
    await expect(page.getByText("only if the guest systems of all VMs")).toHaveCount(0);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("1 of 2")).toBeVisible();
    expect(await core.lastBody("PUT", "/capacity-policy")).toEqual({
      memoryRatio: 1,
      cpuRatio: 4,
      spareServers: 1,
    });
    expect(await core.count("PUT", "/settings")).toBe(0);
  });

  test("a tenant gets half of its memory guaranteed", async ({ page, core }) => {
    await core.put(`${DC}/capacity-policy`, { memoryRatio: 1 });
    await openLimits(page);
    await page.getByLabel("Guaranteed memory (%)").fill("50");
    await expect(page.getByText("A guarantee needs a limit.")).toBeVisible();
    await page.getByLabel("Max memory (GB)").fill("600");
    await expect(page.getByText("300 GB will be held for the tenant.")).toBeVisible();
    await page.getByRole("button", { name: "Save limits" }).click();
    await expect(page.getByText("The servers cannot guarantee this much.")).toBeVisible();

    await page.getByLabel("Max memory (GB)").fill("100");
    await expect(
      page.getByText("50 GB will be held for the tenant. Up to 240 GB can be held.")
    ).toBeVisible();
    await page.getByRole("button", { name: "Save limits" }).click();
    await expect(page.getByLabel("Max memory (GB)")).toHaveCount(0);
    expect(await core.lastBody("PUT", "/guarantee")).toEqual({ cpuPercent: 0, memoryPercent: 50 });

    await page.goto("/tenant/datacenters");
    await expect(page.getByText("50 GB of memory (0 GB used)")).toBeVisible();
  });

  test("a user gives a VM its own guarantee", async ({ page, core }) => {
    await core.put(`${DC}/capacity-policy`, { memoryRatio: 1 });
    await core.patchGrant({ limits: { maxMemoryGb: 8, maxCpus: 8 } });
    await core.put(`${GRANT}/guarantee`, { cpuPercent: 50, memoryPercent: 50 });

    await createVm(page, async () => {
      await expect(
        page.getByText("the 50% that the tenant has guaranteed, which is 1 CPU.")
      ).toBeVisible();
      await page.getByLabel("Guaranteed memory (MB, optional)").fill("2048");
    });
    await expect
      .poll(() => core.lastBody("POST", "/vms"))
      .toMatchObject({
        spec: { compute: { guaranteedMemoryMb: 2048 } },
      });

    // It would get 4 GB, and 2 GB are left.
    await expect(core.create("/vms", VM)).rejects.toThrow();
    await page.getByRole("link", { name: "db-1" }).click();
    const card = page.getByRole("region", { name: "Guaranteed" });
    await expect(card).toContainText("1 CPU, the share of the tenant");
    await expect(card).toContainText("2 GB, set for this VM");
    await page.getByRole("button", { name: "Change guarantee" }).click();
    await page.getByLabel("Guaranteed CPUs (optional)").fill("9");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("at most the CPUs of the VM")).toBeVisible();
    await page.getByLabel("Guaranteed CPUs (optional)").fill("2");
    await page.getByLabel("Guaranteed memory (MB, optional)").fill("");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(card).toContainText("2 CPUs, set for this VM");
    await expect(card).toContainText("1 GB, the share of the tenant");
    expect(await core.lastBody("PUT", "/guarantee")).toEqual({ cpus: 2, memoryMb: null });
  });

  test("a VM page has no guarantee without a share", async ({ page, core }) => {
    const { id } = await core.create("/vms", VM);
    await page.goto(`/tenant/vms/${id}`);
    await expect(page.getByRole("heading", { name: "web-1" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Guaranteed" })).toHaveCount(0);
  });
});
