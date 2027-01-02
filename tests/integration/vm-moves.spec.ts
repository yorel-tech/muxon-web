import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, expect, rowAction, test, type Core } from "./console";

const createVm = (core: Core, values: object = {}) =>
  core.create("/vms", {
    name: "db-1",
    tenant_datacenter_grant_id: "grant-1",
    spec: { storage: { disks: [{ sizeMb: 20480, slot: 0 }] }, network: { nics: [{ slot: 0 }] } },
    ...values,
  });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const mark = (page: Page) => page.getByRole("checkbox", { name: /Do not move while running/ });
const openDialog = async (page: Page, vmId: string) => {
  await page.goto(`/tenant/vms/${vmId}`);
  await button(page, "Actions").click();
  await button(page, "Move to another server").click();
};
const openMoves = async (page: Page) => {
  await page.goto("/system/datacenters/dc-1");
  await page
    .getByRole("tab", { name: "Moves" })
    .or(page.getByRole("main").getByRole("button", { name: "Moves", exact: true }))
    .click();
};

test("moves a running VM to the recommended server", async ({ page, core }) => {
  const vm = await createVm(core);
  await openDialog(page, vm.id);
  await expect(page.getByText("It is on pve-1 now.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "pve-2 (recommended)" })).toBeChecked();
  await expect(page.getByText("20 GB of local disk is copied")).toBeVisible();
  await button(page, "Move now").click();

  await expect(page.getByText("Busy: Move VM to another server")).toBeVisible();
  // It stays usable, and the page of the tenant names no server.
  await expect(page.getByText("You can go on using it.")).toBeVisible();
  await expect(button(page, "Stop")).toBeEnabled();
  await expect(page.getByRole("main")).not.toContainText("pve-2");
  expect(await core.lastBody("POST", "/vm-moves")).toEqual({
    vmId: vm.id,
    targetNodeId: "node-2",
    when: "NOW",
  });
  await expect(page.getByRole("region", { name: "Task results" })).toContainText(
    "Move VM to another server completed on db-1"
  );
});

test("a server that the group rules out cannot be chosen", async ({ page, core }) => {
  const group = await core.create("/datacenters/dc-1/placement-groups", {
    name: "db",
    rule: "APART",
    strength: "REQUIRED",
  });
  await createVm(core, { name: "db-2", nodeId: "node-2", placement_group_id: group.id });
  const vm = await createVm(core, { placement_group_id: group.id });
  await openDialog(page, vm.id);
  await expect(page.getByRole("radio", { name: /^pve-2/ })).toBeDisabled();
  await expect(page.getByText('The placement group "db" keeps its VMs on')).toBeVisible();
  await expect(page.getByRole("radio", { name: /^pve-3/ })).toBeChecked();
});

test("a marked VM only moves when it is stopped, and the move can be cancelled", async ({
  page,
  core,
}) => {
  const vm = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await mark(page).check();
  await expect.poll(() => core.lastBody("PATCH", vm.id)).toEqual({ moveWhileRunning: false });
  await expect(mark(page)).toBeEnabled();

  await openDialog(page, vm.id);
  await expect(page.getByText("It moves when it is next stopped.")).toBeVisible();
  await expect(button(page, "Move now")).toHaveCount(0);
  await button(page, "Move when stopped").click();
  await expect(
    page.getByText("The VM moves to another server when it is next stopped.")
  ).toBeVisible();

  await openMoves(page);
  await expect(page.getByText("Waits until stopped")).toBeVisible();
  await expect(page.getByRole("cell", { name: "pve-2" })).toBeVisible();
  await button(page, "Cancel the move of db-1").click();
  await button(page, "Cancel the move").click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(button(page, "Cancel the move of db-1")).toHaveCount(0);
});

test("a new VM can be marked, and one with devices always is", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE });
  await core.post("/api/v1/datacenters/dc-1/device-types", {
    name: "l40s",
    kind: "PCI",
    sources: ["l40s"],
  });
  const gpu = await createVm(core, {
    spec: { storage: { disks: [{ sizeMb: 20480, slot: 0 }] }, devices: [{ type: "l40s" }] },
  });
  await page.goto(`/tenant/vms/${gpu.id}`);
  await expect(mark(page)).toBeChecked();
  await expect(mark(page)).toBeDisabled();
  await expect(page.getByText("so this is always on")).toBeVisible();

  await page.goto("/tenant/vms");
  await button(page, "Create VM").click();
  await page.getByPlaceholder("my-vm").fill("call-1");
  for (let step = 0; step < 2; step++) await button(page, "Next").click();
  await mark(page).check();
  for (let step = 0; step < 4; step++) await button(page, "Next").click();
  await expect(page.getByText("Does not move to another server")).toBeVisible();
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "call-1" })).toBeVisible();
  expect(await core.lastBody("POST", "/vms")).toMatchObject({ moveWhileRunning: false });
});

test("only users who may move VMs see moves", async ({ page, core }) => {
  await core.reset({ denied: ["placement.moveVms", "vm.resize"] });
  await createVm(core);
  await page.goto("/tenant/vms");
  await page.getByTitle("Actions for db-1", { exact: true }).click();
  await expect(button(page, "Take snapshot")).toBeVisible();
  await expect(button(page, "Move to another server")).toHaveCount(0);
  await page.goto("/system/datacenters/dc-1");
  await expect(page.getByText("Nodes ready")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Moves" })).toHaveCount(0);
  await expect(button(page, "Moves")).toHaveCount(0);

  await core.reset();
  await createVm(core);
  await page.goto("/tenant/vms");
  await rowAction(page, "db-1", "Move to another server");
  await expect(page.getByRole("heading", { name: "Move db-1 to another server" })).toBeVisible();
});
