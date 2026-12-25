import { expect, test, type Core } from "./console";

const DATACENTER = "/api/v1/datacenters/dc-1";

/** Two VMs on Proxmox that Muxon does not manage. A backup of the second is running. */
async function addVms(core: Core) {
  const size = { nodeName: "pve1", powerState: "ON", cpus: 2, memoryMb: 4096 };
  await core.post(`${DATACENTER}/unmanaged-vms`, { ...size, externalId: "101", name: "wiki" });
  await core.post(`${DATACENTER}/unmanaged-vms`, {
    ...size,
    externalId: "102",
    name: "mail",
    blockedReason: "Proxmox is busy with this VM (backup).",
  });
  return core.post("/api/v1/tenants", { name: "example" });
}

test("adopts a VM and releases it again", async ({ page, core }) => {
  const tenant = await addVms(core);
  await page.goto("/system/datacenters/dc-1");
  await page.getByRole("button", { name: "Existing VMs" }).click();
  await expect(page.getByText("Proxmox is busy with this VM (backup).")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adopt mail" })).toBeDisabled();

  await page.getByRole("button", { name: "Adopt wiki" }).click();
  const adopt = page.getByRole("button", { name: "Adopt VM" });
  await expect(page.getByText("also deletes the VM and its disks on Proxmox")).toBeVisible();
  await expect(adopt).toBeDisabled();
  await page.getByRole("combobox").first().selectOption(tenant.id);
  const name = page.getByRole("textbox").last();
  await name.fill("taken");
  await adopt.click();
  await expect(page.getByText("The tenant already has a VM named taken")).toBeVisible();
  await name.fill("team-wiki");
  await adopt.click();

  await expect(page.getByRole("button", { name: "Release team-wiki" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Adopt wiki" })).toHaveCount(0);
  expect(await core.lastBody("POST", "/adopted-vms")).toEqual({
    externalId: "101",
    tenantDatacenterGrantId: "grant-1",
    name: "team-wiki",
  });

  await page.getByRole("button", { name: "Release team-wiki" }).click();
  await page.getByRole("button", { name: "Release VM" }).click();
  await expect(page.getByText("No adopted VMs")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adopt team-wiki" })).toBeVisible();
});

test("does not offer to change a disk that Muxon cannot address", async ({ page, core }) => {
  const vm = await core.create("/vms", {
    name: "adopted",
    tenant_datacenter_grant_id: "grant-1",
    spec: {
      compute: { cpus: 2, memorySizeMb: 2048 },
      storage: {
        disks: [
          { sizeMb: 20480, slot: 0 },
          { sizeMb: 5120, slot: 1, fixed: true },
          { sizeMb: 1024, slot: 3 },
        ],
      },
      network: { nics: [{ slot: 0, isPrimary: true }] },
    },
  });
  await page.goto(`/tenant/vms/${vm.id}`);

  await expect(page.getByText("5 GB · managed on the hypervisor")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove the 5 GB disk" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove the 1 GB disk" })).toBeVisible();
});
