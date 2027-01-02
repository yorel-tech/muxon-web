import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, expect, test, type Core } from "./console";

const SYSTEM = "/api/v1/datacenters/dc-1";
const VM = {
  tenant_datacenter_grant_id: "grant-1",
  spec: { storage: { disks: [{ sizeMb: 20480, slot: 0 }] }, network: { nics: [{ slot: 0 }] } },
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const broken = (page: Page) => page.getByRole("region", { name: "VMs that break a rule" });
const openPlacement = async (page: Page) => {
  await page.goto("/system/datacenters/dc-1");
  await page
    .getByRole("main")
    .getByRole("button", { name: /^Placement/ })
    .click();
};
/** Two VMs of a group on the first server, and none on the others. */
const addGroup = async (core: Core) => {
  const group = await core.create("/datacenters/dc-1/placement-groups", {
    name: "db",
    rule: "APART",
    strength: "REQUIRED",
  });
  const values = { ...VM, placement_group_id: group.id };
  await core.create("/vms", { ...values, name: "db-1" });
  return core.create("/vms", { ...values, name: "db-2" });
};

test("Core lists a VM that breaks its group, and moves it", async ({ page, core }) => {
  const vm = await addGroup(core);
  await page.goto("/system/datacenters/dc-1");
  await expect(page.getByRole("button", { name: "Placement 1" })).toBeVisible();
  await openPlacement(page);

  const row = broken(page).getByRole("row", { name: /db-2/ });
  await expect(row).toContainText("Not compliant");
  await expect(row).toContainText("Group “db” keeps its VMs apart");
  await expect(row).toContainText("Move to pve-2");
  await button(page, "Fix db-2").click();
  await expect(page.getByText("20 GB of local disk is copied")).toBeVisible();
  await button(page, "Move the VM").click();

  await expect(row).toContainText("Moving to pve-2");
  expect(await core.lastBody("POST", "/noncompliant-vms/fix")).toEqual({ vmIds: [vm.id] });
});

test("the page of the VM tells an administrator", async ({ page, core }) => {
  const vm = await addGroup(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByText("Not compliant")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("pve-");
  await page.getByRole("link", { name: /Fix it in the datacenter/ }).click();
  await expect(page).toHaveURL(/\/system\/datacenters\/dc-1$/);
});

test("fixes several VMs that break a policy, and says which one stays", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE });
  const hosts = await core.post(`${SYSTEM}/host-groups`, { name: "licensed", nodeIds: ["node-2"] });
  await core.post(`${SYSTEM}/placement-policies`, {
    name: "Windows license",
    hostGroupId: hosts.id,
    effect: "RUN_ON",
    strength: "REQUIRED",
    osTypes: ["windows"],
  });
  const windows = { ...VM, osType: "windows", nodeId: "node-1" };
  await core.create("/vms", { ...windows, name: "win-1" });
  const second = await core.create("/vms", { ...windows, name: "win-2" });
  await openPlacement(page);
  const list = broken(page);
  await expect(list.getByRole("row", { name: /win-1/ })).toContainText("Policy “Windows license”");

  await list.getByRole("row", { name: /win-1/ }).getByRole("checkbox").check();
  await list.getByRole("row", { name: /win-2/ }).getByRole("checkbox").check();
  await button(page, "Fix selected").click();
  await expect(page.getByText("Fix 2 VMs?")).toBeVisible();
  // One was moved back in the meantime.
  await core.patchVm(second.id, { nodeId: "node-2" });
  await button(page, "Move the VMs").click();

  await expect(list.getByRole("alert")).toContainText(
    "win-2: The VM does not break a rule in this datacenter."
  );
  await expect(list.getByRole("row", { name: /win-2/ })).toHaveCount(0);
});

const repair = (page: Page) => page.getByRole("region", { name: "Automatic repair" });

test("pauses automatic repair and turns it off and on", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE });
  await openPlacement(page);
  const card = repair(page);
  await expect(card).toContainText("VMs with local disks are left to you.");

  await button(page, "Repair settings").click();
  await page.getByRole("checkbox", { name: "Copy local disks to another server" }).check();
  await page.getByLabel("Pause", { exact: true }).selectOption("2");
  await button(page, "Save").click();

  await expect(card).toContainText("Paused until");
  const saved = await core.lastBody("PUT", "/datacenters/dc-1/repair");
  expect(saved).toMatchObject({ automatic: true, copyLocalDisks: true });
  await button(page, "End the pause").click();
  await expect(card).toContainText("VMs with local disks are copied.");

  await button(page, "Repair settings").click();
  await page.getByRole("checkbox", { name: "Repair broken rules without being asked" }).uncheck();
  await button(page, "Save").click();
  await expect(card).toContainText("only when you choose Fix");
  await button(page, "Turn on").click();
  await expect(card).toContainText("15 minutes after it breaks a rule");
});

test("Core has no automatic repair", async ({ page, core }) => {
  await core.reset();
  await openPlacement(page);
  await expect(broken(page)).toBeVisible();
  await expect(repair(page)).toHaveCount(0);
});
