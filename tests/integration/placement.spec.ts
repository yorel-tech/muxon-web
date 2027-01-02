import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, TENANT, expect, rowAction, test, type Core } from "./console";

const SYSTEM = "/api/v1/datacenters/dc-1";
const VM = {
  tenant_datacenter_grant_id: "grant-1",
  spec: { compute: { cpus: 2, memorySizeMb: 4096 } },
};

const addGroup = (core: Core, values: object = {}) =>
  core.create("/datacenters/dc-1/placement-groups", {
    name: "db",
    rule: "APART",
    strength: "REQUIRED",
    ...values,
  });
const addDeviceType = (core: Core) =>
  core.post(`${SYSTEM}/device-types`, {
    name: "l40s",
    description: "GPU",
    kind: "PCI",
    sources: ["l40s"],
  });
const addCpuType = (core: Core, values: object = {}) =>
  core.post(`${SYSTEM}/cpu-types`, {
    name: "modern",
    model: "x86-64-v3",
    flags: ["avx2"],
    isDefault: false,
    ...values,
  });

const next = async (page: Page, steps: number) => {
  for (let step = 0; step < steps; step++) await page.getByRole("button", { name: "Next" }).click();
};
const openWizard = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill(name);
};
const openPlacement = async (page: Page) => {
  await page.goto("/system/datacenters/dc-1");
  await page
    .getByRole("tab", { name: "Placement" })
    .or(page.getByRole("main").getByRole("button", { name: "Placement", exact: true }))
    .click();
};

test.beforeEach(({ core }) => core.reset({ license: ACTIVE_LICENSE }));

test("an administrator keeps Windows VMs on some hosts", async ({ page, core }) => {
  for (const [name, nodeId] of [
    ["win-1", "node-1"],
    ["win-2", "node-2"],
  ]) {
    await core.create("/vms", { ...VM, name, osType: "windows", nodeId });
  }
  await openPlacement(page);
  await expect(page.getByRole("button", { name: "New policy" })).toBeDisabled();

  await page.getByRole("button", { name: "New host group" }).click();
  await page.getByLabel("Name", { exact: true }).fill("licensed");
  await page.getByText("pve-1", { exact: true }).last().click();
  await page.getByRole("button", { name: "Create host group" }).click();
  const hosts = page.getByRole("region", { name: "Host groups" });
  await expect(hosts.getByRole("row", { name: /licensed/ })).toContainText("pve-1");

  await page.getByRole("button", { name: "New policy" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Windows license");
  await page.getByLabel("Host group", { exact: true }).selectOption({ index: 1 });
  await page.getByRole("button", { name: "Create policy" }).click();
  await expect(page.getByText("Say which VMs the policy is for.")).toBeVisible();
  await page.getByText("Windows", { exact: true }).click();
  await expect(
    page.getByText("This applies to 2 VMs. 1 VM breaks it and will not be moved.")
  ).toBeVisible();
  await page.getByRole("button", { name: "Create policy" }).click();

  const policies = page.getByRole("region", { name: "Placement policies" });
  await expect(policies.getByRole("row", { name: /Windows license/ })).toContainText(
    "Must run on licensed"
  );
  await expect(
    page.getByRole("region", { name: "VMs that break a rule" }).getByRole("row", { name: /win-2/ })
  ).toContainText("pve-2");
  expect(await core.lastBody("POST", "/dc-1/placement-policies")).toMatchObject({
    name: "Windows license",
    effect: "RUN_ON",
    strength: "REQUIRED",
    osTypes: ["windows"],
  });

  await page.getByRole("button", { name: "Delete licensed" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(
    page.getByText("Placement policy Windows license uses this host group")
  ).toBeVisible();
});

test("an administrator offers a GPU and a CPU type", async ({ page, core }) => {
  await openPlacement(page);
  await page.getByRole("button", { name: "New device type" }).click();
  await page.getByLabel("Name", { exact: true }).fill("l40s");
  await page.getByLabel("Devices", { exact: true }).selectOption("l40s");
  await page.getByRole("button", { name: "Create device type" }).click();
  await expect(page.getByText("pve-1: 0 of 2 used, 2 free")).toBeVisible();
  expect(await core.lastBody("POST", "/device-types")).toMatchObject({
    kind: "PCI",
    sources: ["l40s"],
  });

  await page.getByRole("button", { name: "New CPU type" }).click();
  await page.getByLabel("Name", { exact: true }).fill("epyc");
  await page.getByLabel("CPU model").selectOption("EPYC");
  await page.getByLabel("CPU features that a server needs").fill("avx2, avx2x");
  await page.getByRole("button", { name: "Create CPU type" }).click();
  await expect(
    page.getByRole("region", { name: "CPU types" }).getByRole("row", { name: /epyc/ })
  ).toContainText("None");
  expect(await core.lastBody("POST", "/cpu-types")).toMatchObject({
    model: "EPYC",
    flags: ["avx2", "avx2x"],
    vendor: null,
  });
});

test("a tenant gets a limit for GPUs, and other limits stay", async ({ page, core }) => {
  await addDeviceType(core);
  await core.patchGrant({ limits: { maxCpus: 64, storageClassLimitsGb: { fast: 100 } } });
  await page.goto(`/system/tenants/${TENANT}`);
  await page
    .getByRole("tab", { name: "Datacenters" })
    .or(page.getByRole("main").getByRole("button", { name: "Datacenters 1" }))
    .click();
  await page.getByTitle("Actions", { exact: true }).click();
  await page.getByRole("button", { name: "Edit limits" }).click();
  await page.getByLabel("Devices of the type l40s").fill("2");
  await page.getByRole("button", { name: "Save limits" }).click();
  await expect(page.getByLabel("Devices of the type l40s")).toHaveCount(0);
  expect(await core.lastBody("PATCH", "/datacenters/dc-1")).toMatchObject({
    limits: { devices: { l40s: 2 }, maxCpus: 64, storageClassLimitsGb: { fast: 100 } },
  });
});

test("a user keeps VMs apart, and a fourth VM is refused at the group", async ({ page, core }) => {
  await page.goto("/tenant/placement-groups");
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("Name", { exact: true }).fill("db");
  await page.getByLabel("How strict").selectOption("REQUIRED");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("row", { name: /db/ })).toContainText("On different servers, always");

  const created = (await core.lastBody("POST", "/placement-groups")) as object;
  expect(created).toEqual({ name: "db", rule: "APART", strength: "REQUIRED" });
  const second = await addGroup(core, { name: "web" });
  for (const name of ["web-1", "web-2", "web-3"]) {
    await core.create("/vms", { ...VM, name, placement_group_id: second.id });
  }

  await page.goto("/tenant/vms");
  await openWizard(page, "web-4");
  await page.getByLabel("Placement group (optional)").selectOption(second.id);
  await next(page, 6);
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(
    page.getByText("No server is free of the other VMs in the placement group.")
  ).toBeVisible();
  await expect(page.getByLabel("Placement group (optional)")).toHaveValue(second.id);

  // Without the group, there is room.
  await page.getByLabel("Placement group (optional)").selectOption("");
  await next(page, 6);
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "web-4" })).toBeVisible();
});

test("a user creates a VM with a GPU and a CPU type", async ({ page, core }) => {
  await addDeviceType(core);
  await addCpuType(core);
  await addCpuType(core, { name: "newest", flags: ["amx"] });
  await core.patchGrant({ limits: { devices: { l40s: 2 } } });
  await core.create("/vms", {
    ...VM,
    name: "old",
    spec: { ...VM.spec, devices: [{ type: "l40s", count: 1 }] },
  });

  await page.goto("/tenant/vms");
  await openWizard(page, "ai-1");
  await next(page, 2);
  await expect(page.getByText("1 of 2 left for this tenant")).toBeVisible();
  await expect(page.getByLabel("CPU type").locator("option", { hasText: "newest" })).toBeDisabled();
  await page.getByLabel("CPU type").selectOption("modern");
  await page.getByLabel("l40s", { exact: true }).fill("5");
  await expect(page.getByLabel("l40s", { exact: true })).toHaveValue("1");
  await next(page, 4);
  await expect(page.getByText(/CPU type modern/)).toBeVisible();
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "ai-1" })).toBeVisible();
  expect(await core.lastBody("POST", "/vms")).toMatchObject({
    spec: { compute: { cpuType: "modern" }, devices: [{ type: "l40s", count: 1 }] },
  });

  await page.getByRole("link", { name: "ai-1" }).click();
  await expect(page.getByText("modern", { exact: true })).toBeVisible();
  await expect(page.getByText("l40s · PCI")).toBeVisible();
});

test("the page of a VM shows its group and changes it", async ({ page, core }) => {
  const group = await addGroup(core);
  const vm = await core.create("/vms", { ...VM, name: "db-1" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await page.getByRole("button", { name: "Change group" }).click();
  await page.getByLabel("Group", { exact: true }).selectOption(group.id);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Rule met")).toBeVisible();

  await page.getByRole("button", { name: "Change group" }).click();
  await page.getByLabel("Group", { exact: true }).selectOption("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Rule met")).toHaveCount(0);
  expect(await core.count("DELETE", `/placement-groups/${group.id}/vms/${vm.id}`)).toBe(1);
});

test("Core has groups and USB devices, but no policies, PCI devices or CPU types", async ({
  page,
  core,
}) => {
  await core.reset();
  await page.goto("/tenant/vms");
  await page.getByRole("link", { name: "Placement groups" }).click();
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("Name", { exact: true }).fill("db");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("row", { name: /db/ })).toContainText("On different servers");
  const { id } = await addGroup(core, { name: "web" });

  await page.goto("/tenant/vms");
  await openWizard(page, "web-1");
  await page.getByLabel("Placement group (optional)").selectOption(id);
  await next(page, 2);
  await expect(page.getByLabel("CPU type")).toHaveCount(0);
  await next(page, 4);
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await page.getByRole("link", { name: "web-1" }).click();
  await expect(page.getByText("Rule met")).toBeVisible();
  await expect(page.getByRole("button", { name: "Change group" })).toBeVisible();

  await openPlacement(page);
  await expect(page.getByRole("heading", { name: "Device types" })).toBeVisible();
  for (const name of ["Placement policies", "Host groups", "CPU types"]) {
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "New device type" }).click();
  await expect(page.getByLabel("Kind", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel(/l40s/)).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill("license-key");
  await page.getByText(/dongle-1 \(1 found\)/).click();
  await page.getByText(/dongle-2 \(1 found\)/).click();
  await page.getByRole("button", { name: "Create device type" }).click();
  await expect(page.getByRole("row", { name: /license-key/ })).toContainText("USB");
  await expect(page.getByText("pve-1: 0 of 2 used, 2 free")).toBeVisible();
  expect(await core.lastBody("POST", "/device-types")).toMatchObject({
    kind: "USB",
    sources: ["dongle-1", "dongle-2"],
  });
});

test("with two servers, groups stay but a new one cannot be created", async ({ page, core }) => {
  const note = page.getByText("New placement groups need a datacenter with at least three servers");
  await page.goto("/tenant/placement-groups");
  await expect(page.getByRole("button", { name: "New group" })).toBeEnabled();
  await expect(note).toHaveCount(0);

  await core.reset({ servers: 2 });
  await page.reload();
  await expect(note).toBeVisible();
  await expect(page.getByRole("button", { name: "New group" })).toBeDisabled();
});

test("someone who may only look gets no buttons", async ({ page, core }) => {
  await core.reset({
    license: ACTIVE_LICENSE,
    denied: ["placement.manageGroups", "placement.managePolicies", "placement.manageHardware"],
  });
  await addGroup(core);
  await page.goto("/tenant/placement-groups");
  await expect(page.getByRole("row", { name: /db/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "New group" })).toHaveCount(0);
  await openPlacement(page);
  await expect(page.getByRole("heading", { name: "Host groups" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^New / })).toHaveCount(0);
});

test("an administrator sees which VM misses its unplugged dongle", async ({ page, core }) => {
  await core.reset({ unplugged: "dongle-3" });
  await core.post(`${SYSTEM}/device-types`, {
    name: "license-key",
    kind: "USB",
    sources: ["dongle-1", "dongle-3"],
  });
  await core.create("/vms", {
    ...VM,
    name: "erp",
    spec: { ...VM.spec, devices: [{ type: "license-key", count: 1 }] },
  });
  await openPlacement(page);
  await expect(
    page.getByText("pve-1: dongle-3 is not plugged in, so the VM erp cannot start")
  ).toBeVisible();
});

const openDeviceForm = async (page: Page, name: string, source: string) => {
  await page.getByRole("button", { name: "New device type" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Devices", { exact: true }).selectOption(source);
};

test("an administrator splits a card, and a tenant gets a share", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE, sharedGpu: true });
  await openPlacement(page);
  await openDeviceForm(page, "a5000-8gb", "a5000");
  await page.getByRole("button", { name: "Create device type" }).click();
  await expect(page.getByText("Say which profile a VM gets.")).toBeVisible();
  await page
    .getByLabel("Share of a card")
    .selectOption({ label: "NVIDIA RTXA5000-8Q, 8 GB (nvidia-660)" });
  await expect(page.getByLabel("VMs per card")).toHaveValue("3");
  await expect(page.getByLabel("Shares per VM (optional)")).toHaveValue("1");
  await page.getByRole("button", { name: "Create device type" }).click();
  await expect(page.getByText("nvidia-660, 3 VMs per card")).toBeVisible();
  await expect(page.getByText("pve-1: 0 of 3 used, 3 free")).toBeVisible();
  expect(await core.lastBody("POST", "/device-types")).toMatchObject({
    sources: ["a5000"],
    profile: "nvidia-660",
    sharesPerDevice: 3,
    sharesPerVm: 1,
  });

  // The same card cannot be split in a second way.
  await openDeviceForm(page, "a5000-12gb", "a5000-full");
  await page.getByLabel("Profile", { exact: true }).fill("nvidia-661");
  await page.getByLabel("VMs per card").fill("2");
  await page.getByRole("button", { name: "Create device type" }).click();
  await expect(page.getByText(/"a5000-8gb" has one of the same cards/)).toBeVisible();

  await core.patchGrant({ limits: { devices: { "a5000-8gb": 2 } } });
  await page.goto("/tenant/vms");
  await openWizard(page, "ai-1");
  await next(page, 2);
  await expect(page.getByText("a5000-8gb (shared)")).toBeVisible();
  await expect(page.getByText(/nvidia-660/)).toHaveCount(0);
  await page.getByLabel("a5000-8gb", { exact: true }).fill("1");
  await next(page, 4);
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await page.getByRole("link", { name: "ai-1" }).click();
  await expect(page.getByText("a5000-8gb · PCI · shared")).toBeVisible();
  await expect(page.getByText(/The console can stay black/)).toBeVisible();
});

test("an administrator enters the profile of a card that is full", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE, sharedGpu: true });
  await openPlacement(page);
  await openDeviceForm(page, "a5000-12gb", "a5000-full");
  await expect(page.getByLabel("Share of a card")).toHaveCount(0);
  await page.getByLabel("Profile", { exact: true }).fill("nvidia-661");
  await page.getByLabel("VMs per card").fill("two");
  await page.getByRole("button", { name: "Create device type" }).click();
  await expect(page.getByText("Say how many VMs share one card.")).toBeVisible();
  await page.getByLabel("VMs per card").fill("2");
  await page.getByRole("button", { name: "Create device type" }).click();

  await expect(page.getByText(/No server has named this profile yet/)).toBeVisible();
  expect(await core.lastBody("POST", "/device-types")).toMatchObject({
    profile: "nvidia-661",
    sharesPerDevice: 2,
    sharesPerVm: null,
  });
});
