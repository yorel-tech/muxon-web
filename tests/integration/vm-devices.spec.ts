import { expect, test, TENANT, type Core } from "./console";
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
