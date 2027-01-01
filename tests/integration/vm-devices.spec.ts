import { ACTIVE_LICENSE, expect, test, TENANT, type Core } from "./console";
import { API_PORT } from "./settings";

/** A running VM with one disk and one network card, and a subnet to add another card to. */
async function createVm(core: Core) {
  const vpc = await core.create("/vpcs", { name: "apps", cidr: "10.0.0.0/16" });
  const subnet = await core.create(`/vpcs/${vpc.id}/subnets`, {
    name: "web",
    cidr: "10.0.1.0/24",
    datacenterId: "dc-1",
  });
  const group = await core.create(`/vpcs/${vpc.id}/security-groups`, { name: "ssh" });
  const vm = await core.create("/vms", {
    name: "db-1",
    tenant_datacenter_grant_id: "grant-1",
    spec: {
      storage: { vmStorageClass: "standard", disks: [{ sizeMb: 20480, slot: 0 }] },
      network: { nics: [{ slot: 0, network: "lan", isPrimary: true }] },
    },
  });
  return { vm, vpc, subnet, group };
}

test("adds a disk and removes it again", async ({ page, core }) => {
  const { vm } = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByText("20 GB · standard · boot")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove the 20 GB disk" })).toHaveCount(0);

  await page.getByRole("button", { name: "Add disk" }).click();
  const dialog = page.locator("form");
  await dialog.getByRole("spinbutton").fill("5");
  await dialog.getByRole("button", { name: "Add disk" }).click();

  await expect(page.getByText("5 GB · standard")).toBeVisible();
  expect(await core.lastBody("POST", `/vms/${vm.id}/disks`)).toEqual({ sizeMb: 5120 });

  page.on("dialog", (confirmation) => confirmation.accept());
  await page.getByRole("button", { name: "Remove the 5 GB disk" }).click();
  await expect(page.getByText("5 GB · standard")).toHaveCount(0);
});

test("adds a network card with a security group", async ({ page, core }) => {
  // The subnet is active from the second time it is read.
  const { vm, vpc, subnet, group } = await createVm(core);
  await page.request.get(
    `http://localhost:${API_PORT}/api/v1/tenants/${TENANT}/vpcs/${vpc.id}/subnets`
  );
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByRole("button", { name: "Remove network card 1" })).toHaveCount(0);

  await page.getByRole("button", { name: "Add network card" }).click();
  const dialog = page.locator("form");
  await dialog.getByRole("combobox").selectOption(subnet.id);
  await dialog.getByRole("checkbox", { name: "ssh" }).check();
  await dialog.getByRole("button", { name: "Add network card" }).click();

  await expect(page.getByText(`Subnet ${subnet.id}`)).toBeVisible();
  expect(await core.lastBody("POST", `/vms/${vm.id}/nics`)).toEqual({
    subnetId: subnet.id,
    securityGroupIds: [group.id],
  });
  await expect(page.getByRole("button", { name: "Remove network card 2" })).toBeEnabled();
});

test("offers no changes to a user who may only look", async ({ page, core }) => {
  await core.reset({ readOnly: true });
  const { vm } = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByText("20 GB · standard · boot")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add disk" })).toHaveCount(0);
});

/** A GPU and a license key that the tenant can use. */
async function offerDevices(core: Core, limit = 2) {
  for (const [name, kind, source] of [
    ["l40s", "PCI", "l40s"],
    ["license-key", "USB", "dongle-1"],
  ]) {
    await core.post("/api/v1/datacenters/dc-1/device-types", { name, kind, sources: [source] });
  }
  await core.patchGrant({ limits: { devices: { l40s: limit, "license-key": limit } } });
}

test("adds a USB device to a running VM, and removes it", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE });
  await offerDevices(core);
  const { vm } = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await page.getByRole("button", { name: "Add device" }).click();
  const dialog = page.locator("form");
  await expect(dialog.locator("option", { hasText: "l40s (stop the VM first)" })).toBeDisabled();
  await dialog.getByRole("combobox").selectOption("license-key");
  await expect(dialog.getByText(/Some cards need a VM/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Add device" }).click();

  await expect(page.getByText("license-key · USB")).toBeVisible();
  expect(await core.lastBody("POST", `/vms/${vm.id}/devices`)).toEqual({ type: "license-key" });

  let question = "";
  page.on("dialog", (confirmation) => {
    question = confirmation.message();
    void confirmation.accept();
  });
  await page.getByRole("button", { name: "Remove the device license-key" }).click();
  await expect(page.getByText("license-key · USB")).toHaveCount(0);
  expect(question).toContain("It disappears from the running VM at once.");
});

test("gives a stopped VM a GPU, and says when no device is free", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE });
  await offerDevices(core);
  const created = await core.create("/vms", {
    name: "ai-1",
    status: "STOPPED",
    tenant_datacenter_grant_id: "grant-1",
    spec: { compute: { cpus: 2, memorySizeMb: 4096 } },
  });
  await page.goto(`/tenant/vms/${created.id}`);
  const dialog = page.locator("form");
  await page.getByRole("button", { name: "Add device" }).click();
  await dialog.getByRole("combobox").selectOption("l40s");
  await expect(dialog.getByText(/Some cards need a VM/)).toBeVisible();
  await dialog.getByRole("button", { name: "Add device" }).click();
  await expect(page.getByText("l40s · PCI")).toBeVisible();

  // The limit is two, but there is only one key.
  for (const isRefused of [false, true]) {
    await page.getByRole("button", { name: "Add device" }).click();
    await dialog.getByRole("combobox").selectOption("license-key");
    await dialog.getByRole("button", { name: "Add device" }).click();
    await expect(
      isRefused
        ? dialog.getByText(/has no free device of the type "license-key"/)
        : page.getByText("license-key · USB")
    ).toBeVisible();
  }
});

test("offers no devices without a limit, and none that the blueprint closes", async ({
  page,
  core,
}) => {
  await core.reset({ license: ACTIVE_LICENSE });
  await offerDevices(core, 0);
  const { vm } = await createVm(core);
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByRole("button", { name: "Add disk" })).toBeVisible();
  await expect(page.getByText("USB and PCI devices")).toHaveCount(0);

  await core.patchGrant({ limits: { devices: { "license-key": 1 } } });
  const closed = await core.create("/vms", {
    name: "erp",
    tenant_datacenter_grant_id: "grant-1",
    restricted_actions: ["DEVICES"],
    spec: { devices: [{ type: "license-key", count: 1 }] },
  });
  await page.goto(`/tenant/vms/${closed.id}`);
  const remove = page.getByRole("button", { name: "Remove the device license-key" });
  await expect(remove).toBeDisabled();
  await expect(remove).toHaveAttribute("title", "The blueprint of this VM does not allow this.");
  await expect(page.getByRole("button", { name: "Add device" })).toBeDisabled();
});
