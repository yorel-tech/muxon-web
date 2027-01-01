import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, expect, test, type Core } from "./console";

const SETTINGS = "/api/v1/datacenters/dc-1/settings";
const settingsTab = (page: Page) =>
  page
    .getByRole("tab", { name: "Settings" })
    .or(page.getByRole("main").getByRole("button", { name: "Settings", exact: true }));
const setDefault = (core: Core, defaultStorageClass: string) =>
  core.put(SETTINGS, { storageClasses: [], defaultStorageClass });

test("an administrator sets the default, and a local one comes with a warning", async ({
  page,
  core,
}) => {
  await page.goto("/system/datacenters/dc-1");
  await settingsTab(page).click();
  await page.getByRole("button", { name: "Edit" }).click();
  const field = page.getByLabel("Default storage class");
  const warning = page.getByText("local-lvm is local to one server.");

  await field.selectOption("standard");
  await expect(warning).toHaveCount(0);
  await field.selectOption("fast");
  await expect(warning).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(field).toHaveCount(0);
  await expect(page.getByText("fast", { exact: true })).toBeVisible();
  expect(await core.lastBody("PUT", "/dc-1/settings")).toMatchObject({
    defaultStorageClass: "fast",
  });

  // It can be taken away again.
  await page.getByRole("button", { name: "Edit" }).click();
  await field.selectOption("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(field).toHaveCount(0);
  expect(await core.lastBody("PUT", "/dc-1/settings")).not.toHaveProperty("defaultStorageClass");
});

test("the form of a new VM shows the default, and another class can be chosen", async ({
  page,
  core,
}) => {
  await setDefault(core, "standard");
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Next" }).click();
  const choices = page.locator("select", { hasText: "Default (standard)" });
  await expect(choices).toHaveCount(2);

  await choices.first().selectOption("fast");
  await expect(page.locator("select", { hasText: "Same as the VM (fast)" })).toHaveCount(1);
  await choices.first().selectOption("");
  for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "web-1" })).toBeVisible();

  // Core fills it in, so that the rules are the same for everyone.
  const sent = (await core.lastBody("POST", "/vms")) as {
    spec: { storage: { vmStorageClass?: string } };
  };
  expect(sent.spec.storage.vmStorageClass).toBeUndefined();
});

test("deploying a blueprint says where its disks go", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE });
  await setDefault(core, "standard");
  await core.create("/blueprints", {
    name: "shop",
    definition: "formatVersion: 1\nresources: {web: {type: vm, template: t}}",
    inputs: [],
  });
  await page.goto("/tenant/blueprints");
  await page
    .getByRole("button", { name: /^Deploy/ })
    .first()
    .click();
  await expect(
    page.getByText("VMs without a storage class in the blueprint get standard.")
  ).toBeVisible();
});
