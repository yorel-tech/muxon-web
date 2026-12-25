import type { Page } from "@playwright/test";
import { expect, rowAction, test, type Core } from "./console";

const createVm = (core: Core, values: object = {}) =>
  core.create("/vms", {
    name: "db-1",
    tenant_datacenter_grant_id: "grant-1",
    spec: { storage: { disks: [{ sizeMb: 20480, slot: 0 }] }, network: { nics: [{ slot: 0 }] } },
    ...values,
  });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const result = (page: Page) => page.getByRole("region", { name: "Task results" });

test("stops, starts and restarts a VM on its page", async ({ page, core }) => {
  const vm = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(button(page, "Restart")).toBeVisible();
  await expect(button(page, "Start")).toHaveCount(0);

  await button(page, "Stop").click();
  await expect(page.getByRole("heading", { name: "Stop db-1?" })).toBeVisible();
  expect(await core.count("POST", `/vms/${vm.id}/stop`)).toBe(0);
  await button(page, "Stop VM").click();
  await expect(page.getByText("Busy: Stop VM")).toBeVisible();
  await expect(button(page, "Stop")).toBeDisabled();
  await expect(button(page, "Delete")).toBeDisabled();
  await expect(result(page)).toContainText("Stop VM completed on db-1");

  await button(page, "Start").click();
  await expect(page.getByText("Busy: Start VM")).toBeVisible();
  await expect(result(page)).toContainText("Start VM completed on db-1");

  await button(page, "Restart").click();
  await button(page, "Restart VM").click();
  await expect(result(page)).toContainText("Restart VM completed on db-1");
  for (const action of ["stop", "start", "restart"]) {
    expect(await core.count("POST", `/vms/${vm.id}/${action}`)).toBe(1);
  }
});

test("deletes a VM from the list, after a confirmation", async ({ page, core }) => {
  const vm = await createVm(core);
  await page.goto("/tenant/vms");
  await rowAction(page, "db-1", "Delete");
  await expect(page.getByText("removed with all its disks and snapshots")).toBeVisible();
  await button(page, "Cancel").click();
  expect(await core.count("DELETE", `/vms/${vm.id}`)).toBe(0);

  await rowAction(page, "db-1", "Delete");
  await button(page, "Delete VM").click();
  await expect(result(page)).toContainText("Delete VM completed on db-1");
  expect(await core.count("DELETE", `/vms/${vm.id}`)).toBe(1);

  // Core keeps the record of a deleted VM, and there is nothing left to do with it.
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByText("DELETED", { exact: true })).toBeVisible();
  for (const name of ["Start", "Restart", "Delete", "Actions"]) {
    await expect(button(page, name)).toHaveCount(0);
  }
});

test("says why Core refuses to start an expired VM", async ({ page, core }) => {
  const vm = await createVm(core, { status: "STOPPED", expires_at: "2026-01-01T00:00:00Z" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await button(page, "Start").click();
  await expect(result(page)).toContainText("Start VM failed on db-1");
  await expect(result(page)).toContainText("The VM has expired. Renew it before you run it.");
  await expect(button(page, "Start")).toBeEnabled();
});

test("offers a restart to a VM in error", async ({ page, core }) => {
  const vm = await createVm(core, { status: "ERROR" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(button(page, "Stop")).toHaveCount(0);
  await button(page, "Restart").click();
  await button(page, "Restart VM").click();
  await expect(page.getByText("ACTIVE", { exact: true })).toBeVisible();
});

test("shows no power controls to a user who may only look", async ({ page, core }) => {
  await core.reset({ readOnly: true });
  const vm = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByRole("heading", { name: "db-1" })).toBeVisible();
  for (const name of ["Start", "Stop", "Restart", "Delete"]) {
    await expect(button(page, name)).toHaveCount(0);
  }
  await page.goto("/tenant/vms");
  await page.getByTitle("Actions for db-1").click();
  await expect(button(page, "View details")).toBeVisible();
  await expect(button(page, "Delete")).toHaveCount(0);
});

test("keeps the whole menu of the last VM in the window", async ({ page, core }) => {
  for (let i = 1; i <= 10; i++) await createVm(core, { name: `vm-${i}` });
  await page.goto("/tenant/vms");
  const trigger = page.getByTitle("Actions for vm-10", { exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await expect(button(page, "Delete")).toBeInViewport({ ratio: 1 });
});
