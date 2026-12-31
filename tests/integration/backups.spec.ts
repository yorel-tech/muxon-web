import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, TENANT, expect, test, type Core } from "./console";

const VM = { spec: { compute: { cpus: 2, memorySizeMb: 4096 } } };
const SIZE = { cpus: 2, memoryMb: 4096, diskMb: 20480 };

const storage = (values: object) => ({
  type: "nfs",
  backupServer: false,
  freeBytes: 2 ** 40,
  totalBytes: 2 ** 41,
  missingRights: [],
  ...values,
});

const addCluster = (core: Core, values: object = {}) =>
  core.post("/test/backup-clusters", {
    name: "Main",
    nodes: [{ name: "pve-1", timeZone: "Asia/Kolkata" }],
    storages: [storage({ name: "nas" })],
    ...values,
  });

const addPolicy = (core: Core, clusterId: string, values: object = {}) =>
  core.post("/api/v1/backup-policies", {
    name: "Nightly",
    enabled: true,
    schedule: { kind: "DAILY", time: "02:00" },
    retention: { managedBy: "MUXON", keepDaily: 7 },
    targets: [{ clusterId, storage: "nas" }],
    daysAfterDeletion: 30,
    ...values,
  });

/** A policy that the tenant can use, and gets for new VMs. */
async function addDefaultPolicy(core: Core, values: object = {}) {
  const cluster = await addCluster(core);
  const policy = await addPolicy(core, cluster.id, values);
  await core.put(`/api/v1/backup-rules/${TENANT}`, {
    policyIds: [policy.id],
    defaultPolicyId: policy.id,
    allowNoPolicy: true,
    maxManualBackups: 2,
  });
  return policy;
}

const restore = (page: Page) => page.getByRole("button", { name: /^Restore the backup of/ });

test.beforeEach(({ core }) => core.reset({ license: ACTIVE_LICENSE }));

test("an administrator adds a policy, and learns which right is missing", async ({
  page,
  core,
}) => {
  await addCluster(core, {
    storages: [
      storage({ name: "nas", missingRights: ["Sys.Modify on /"] }),
      storage({ name: "local", problem: "Only one node has it" }),
      storage({ name: "pbs", type: "pbs", backupServer: true }),
    ],
    otherJobs: [
      {
        id: "backup-1",
        comment: "Old nightly",
        enabled: true,
        schedule: "02:00",
        policySchedule: { kind: "DAILY", time: "02:00" },
        storage: "pbs",
        allGuests: true,
        vms: [],
      },
    ],
  });
  await page.goto("/system/backups");
  await expect(page.getByText("Missing right in Proxmox: Sys.Modify on /")).toBeVisible();

  await page.getByRole("button", { name: "New policy" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Nightly");
  await expect(page.getByText("local cannot be used: Only one node has it")).toBeVisible();
  await page.getByLabel("Storage on Main", { exact: true }).selectOption("nas");
  await expect(page.getByText(/Times are in Asia\/Kolkata/)).toBeVisible();
  await expect(page.getByText(/at the same time as a job .* Old nightly/)).toBeVisible();
  await expect(page.getByText(/Missing in Proxmox: Sys.Modify on \//)).toBeVisible();
  await expect(page.getByRole("link", { name: "How to give Muxon this right" })).toBeVisible();
  await page.getByRole("button", { name: "Create policy" }).click();
  await expect(page.getByText("Muxon lacks Sys.Modify on / in Proxmox")).toBeVisible();

  await page.getByLabel("Storage on Main", { exact: true }).selectOption("pbs");
  await page.getByLabel("Who deletes old backups").selectOption("STORAGE");
  await page.getByRole("button", { name: "Create policy" }).click();
  await expect(page.getByText("Every day at 02:00")).toBeVisible();
  await expect(page.getByText("The backup server decides")).toBeVisible();
  expect(await core.lastBody("POST", "/backup-policies")).toMatchObject({
    name: "Nightly",
    enabled: true,
    schedule: { kind: "DAILY", time: "02:00" },
    retention: { managedBy: "STORAGE" },
    targets: [{ storage: "pbs" }],
    daysAfterDeletion: 30,
  });
});

test("a policy starts from a job in Proxmox", async ({ page, core }) => {
  await addCluster(core, {
    otherJobs: [
      {
        id: "backup-1",
        comment: "Weekend",
        enabled: true,
        schedule: "sat 03:30",
        policySchedule: { kind: "WEEKLY", time: "03:30", days: ["SATURDAY"] },
        storage: "nas",
        allGuests: true,
        retention: { weekly: 8 },
        vms: [{ id: "vm-1", name: "web-1", tenantId: TENANT, backedUpTwice: true }],
      },
    ],
  });
  await page.goto("/system/backups");
  await expect(page.getByText("Backed up twice: web-1")).toBeVisible();
  await page.getByRole("button", { name: "Start a policy from Weekend" }).click();
  await expect(page.getByText(/until someone removes it in Proxmox/)).toBeVisible();
  await page.getByRole("button", { name: "Create policy" }).click();
  await expect(page.getByText("Every Saturday at 03:30")).toBeVisible();
  await expect(page.getByText("Keeps 8 weekly")).toBeVisible();
});

test("an administrator sees which VMs are overdue, and cannot delete a used policy", async ({
  page,
  core,
}) => {
  const policy = await addDefaultPolicy(core);
  const backup = {
    status: "OVERDUE",
    policy_id: policy.id,
    policy_name: "Nightly",
    last_backup_at: "2026-01-02T10:00:00Z",
  };
  await core.create("/vms", { ...VM, name: "web-1", backup });
  await page.goto("/system/backups");
  await page.getByRole("button", { name: "VMs with Nightly" }).click();
  await expect(page.getByRole("row", { name: /web-1/ }).getByText("Overdue")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Delete Nightly" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.getByText("VMs use this policy")).toBeVisible();
});

test("an administrator sets the rules of a tenant", async ({ page, core }) => {
  const cluster = await addCluster(core);
  const policy = await addPolicy(core, cluster.id);
  await page.goto(`/system/tenants/${TENANT}`);
  await page
    .getByRole("tab", { name: "Backups" })
    .or(page.getByRole("main").getByRole("button", { name: "Backups" }))
    .click();
  await page.getByText("Nightly", { exact: true }).first().click();
  await page.getByLabel("Policy of new VMs").selectOption({ label: "Nightly" });
  await page.getByText(/to existing VMs without a policy/).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/VMs without a policy have the default now/)).toBeVisible();
  expect(await core.lastBody("PUT", `/backup-rules/${TENANT}`)).toEqual({
    policyIds: [policy.id],
    defaultPolicyId: policy.id,
    allowNoPolicy: true,
    maxManualBackups: 5,
    applyToExisting: true,
  });
});

test("the list shows an overdue VM, and a new VM gets a policy", async ({ page, core }) => {
  const policy = await addDefaultPolicy(core);
  await core.create("/vms", {
    ...VM,
    name: "late",
    backup: {
      status: "OVERDUE",
      policy_id: policy.id,
      policy_name: "Nightly",
      last_backup_at: "2026-01-02T10:00:00Z",
    },
  });
  await page.goto("/tenant/vms");
  const row = page.getByRole("row", { name: /late/ });
  await expect(row.getByText("Overdue")).toBeVisible();
  await expect(row.getByText(/Last backup: .*2026/)).toBeVisible();

  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  await expect(page.getByLabel("Backup policy")).toHaveValue(policy.id);
  for (let step = 0; step < 6; step++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "web-1" })).toBeVisible();
  expect(await core.lastBody("POST", "/vms")).toMatchObject({ backup_policy_id: policy.id });
});

test("a user backs up a VM, restores it as a copy and deletes the backup", async ({
  page,
  core,
}) => {
  const policy = await addDefaultPolicy(core);
  const vm = await core.create("/vms", {
    ...VM,
    name: "web-1",
    tenant_datacenter_grant_id: "grant-1",
  });
  await core.post("/test/backups", { ...SIZE, vmId: vm.id, madeAt: "2026-01-02T10:00:00Z" });
  await page.goto(`/tenant/vms/${vm.id}`);

  await restore(page).click();
  await expect(page.getByLabel("As a new VM")).toBeChecked();
  await expect(page.getByText(/the same host name and the same accounts/)).toBeVisible();
  await expect(page.getByLabel("Name of the new VM")).toHaveValue("web-1-restored");
  await page.getByRole("button", { name: "Restore", exact: true }).last().click();
  await expect(page.getByText(/the same host name/)).toHaveCount(0);
  expect(await core.lastBody("POST", "/restore")).toEqual({
    name: "web-1-restored",
    tenantDatacenterGrantId: "grant-1",
    nics: [],
    backupPolicyId: policy.id,
    start: false,
  });

  await page.getByRole("button", { name: "Back up now" }).click();
  await page.getByLabel("Note (optional)").fill("Before the update");
  await page.getByRole("button", { name: "Back up", exact: true }).click();
  await expect(page.getByText("Before the update")).toBeVisible();
  expect(await core.lastBody("POST", "/backups")).toEqual({
    note: "Before the update",
    keepDays: 30,
  });

  // Only the manual backup can be deleted.
  await page.getByRole("button", { name: /^Delete the backup of/ }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.getByText("Before the update")).toHaveCount(0);
});

test("replacing a VM needs its name, and the VM to be stopped", async ({ page, core }) => {
  await addDefaultPolicy(core);
  const vm = await core.create("/vms", { ...VM, name: "web-1", status: "STOPPED" });
  const backup = { ...SIZE, vmId: vm.id, madeAt: "2026-01-02T10:00:00Z" };
  const { id } = await core.post("/test/backups", backup);
  await page.goto(`/tenant/vms/${vm.id}`);
  await restore(page).click();
  await page.getByLabel("Over this VM").check();
  await expect(page.getByText("All its snapshots")).toBeVisible();
  await expect(page.getByText("Disks that it got since then")).toBeVisible();
  await expect(page.getByLabel("Back up the current state first")).toBeChecked();
  const replace = page.getByRole("button", { name: "Replace the VM" });
  await expect(replace).toBeDisabled();
  await page.getByLabel("Type web-1 to confirm").fill("web");
  await expect(replace).toBeDisabled();
  await page.getByLabel("Type web-1 to confirm").fill("web-1");
  await replace.click();
  await expect(replace).toHaveCount(0);
  expect(await core.lastBody("POST", "/restore")).toEqual({
    backupId: id,
    vmName: "web-1",
    backUpFirst: true,
  });

  const running = await core.create("/vms", { ...VM, name: "web-2" });
  await core.post("/test/backups", { ...backup, vmId: running.id });
  await page.goto(`/tenant/vms/${running.id}`);
  await restore(page).click();
  await page.getByLabel("Over this VM").check();
  await page.getByLabel("Type web-2 to confirm").fill("web-2");
  await expect(page.getByText(/Only a stopped VM can be replaced/)).toBeVisible();
  await expect(replace).toBeDisabled();
});

test("a broken VM can be replaced without another backup", async ({ page, core }) => {
  await addDefaultPolicy(core);
  const vm = await core.create("/vms", { ...VM, name: "web-1", status: "ERROR" });
  await core.post("/test/backups", { ...SIZE, vmId: vm.id, madeAt: "2026-01-02T10:00:00Z" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await restore(page).click();
  await page.getByLabel("Over this VM").check();
  await page.getByText("Back up the current state first").click();
  await page.getByLabel("Type web-1 to confirm").fill("web-1");
  await page.getByRole("button", { name: "Replace the VM" }).click();
  await expect(page.getByLabel("Type web-1 to confirm")).toHaveCount(0);
  expect(await core.lastBody("POST", "/restore")).toMatchObject({ backUpFirst: false });
});

test("a deleted VM is restored after approval", async ({ page, core }) => {
  await core.post("/api/v1/approval-rules", {
    tenantId: TENANT,
    name: "Large",
    approver: "TENANT",
    maxCpus: 1,
    maxMemoryMb: null,
    maxStorageGb: null,
    templateIds: [],
    blueprintIds: [],
    maxMonthlyCost: null,
  });
  const { id: vmId } = await core.post("/test/deleted-vms", {
    name: "old-shop",
    deletedAt: "2026-01-03T10:00:00Z",
    backupsDeletedAt: "2026-02-02T10:00:00Z",
  });
  await core.post("/test/backups", { ...SIZE, vmId, madeAt: "2026-01-02T10:00:00Z" });
  await page.goto("/tenant/deleted-vms");
  await expect(page.getByText(/Its backups are deleted .*2026/)).toBeVisible();
  await page.getByRole("button", { name: /^Restore old-shop from/ }).click();
  await expect(page.getByLabel("Over this VM")).toHaveCount(0);
  await expect(page.getByText("This needs approval")).toBeVisible();
  await page.getByRole("button", { name: "Request approval" }).click();
  await expect(page.getByText("Waiting for approval")).toBeVisible();
  await page.getByRole("link", { name: "Open the request" }).click();
  await expect(page.getByText("New VM old-shop-restored from a backup").first()).toBeVisible();
});

test("a user who may only look sees no buttons", async ({ page, core }) => {
  await core.reset({ license: ACTIVE_LICENSE, readOnly: true });
  await addDefaultPolicy(core);
  const vm = await core.create("/vms", { ...VM, name: "web-1" });
  await core.post("/test/backups", { ...SIZE, vmId: vm.id, madeAt: "2026-01-02T10:00:00Z" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByText(/^Scheduled/)).toBeVisible();
  await expect(restore(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Back up now|Change policy/ })).toHaveCount(0);
});

test("the backup server decides how long a manual backup stays", async ({ page, core }) => {
  await addDefaultPolicy(core, { retention: { managedBy: "STORAGE" } });
  const vm = await core.create("/vms", { ...VM, name: "web-1" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await page.getByRole("button", { name: "Back up now" }).click();
  await expect(page.getByText(/The backup server decides how long/)).toBeVisible();
  await expect(page.getByLabel("Keep for days")).toHaveCount(0);
});

test("Core has no backups", async ({ page, core }) => {
  await core.reset();
  const vm = await core.create("/vms", { ...VM, name: "web-1" });
  await page.goto(`/tenant/vms/${vm.id}`);
  await expect(page.getByText("Recent tasks")).toBeVisible();
  await expect(page.getByText("Backups", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Deleted VMs" })).toHaveCount(0);
  await page.goto("/tenant/vms");
  await expect(page.getByRole("link", { name: "web-1" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Backups" })).toHaveCount(0);
  await page.goto("/system/dashboard");
  await expect(page.getByRole("link", { name: "Storage" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Backups" })).toHaveCount(0);
});
