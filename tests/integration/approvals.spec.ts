import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, TENANT, expect, rowAction, test, type Core } from "./console";

const SMALL = {
  spec: {
    compute: { cpus: 2, memorySizeMb: 4096 },
    storage: { disks: [{ sizeMb: 20480, slot: 0 }] },
  },
};
const RULE = {
  tenantId: TENANT,
  name: "Large VMs",
  approver: "TENANT",
  maxCpus: 3,
  maxMemoryMb: null,
  maxStorageGb: null,
  templateIds: [],
  blueprintIds: [],
  maxMonthlyCost: null,
};
/** Someone else asks for this. */
const REQUEST = {
  tenantId: TENANT,
  tenantName: "Example",
  kind: "VM_CREATE",
  approver: "TENANT",
  requester: "Alex",
  targetName: "db-1",
  vms: [{ name: "db-1", after: { cpus: 16, memoryMb: 32768, storageMb: 102400 } }],
  monthlyCost: 180,
  currency: "EUR",
  reasons: ["16 vCPUs, more than 8 need approval"],
  note: "For the new shop",
};

/** A user whom the rules hold. */
const asUser = (core: Core) =>
  core.reset({
    license: ACTIVE_LICENSE,
    denied: ["approval.manageRules", "approval.decide", "approval.decideAny"],
  });
const addRule = (core: Core, rule: object = {}) =>
  core.post("/api/v1/approval-rules", { ...RULE, ...rule });

const openRequest = async (page: Page, name: string) => {
  await expect(page.getByText("Your request was sent.")).toBeVisible();
  await page.getByRole("link", { name: "Open the request" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
};

test.beforeEach(({ core }) => core.reset({ license: ACTIVE_LICENSE }));

test("an administrator adds, edits and deletes a rule", async ({ page, core }) => {
  await page.goto(`/system/tenants/${TENANT}`);
  await page.getByRole("button", { name: "Approvals" }).click();
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Large VMs");
  await page.getByRole("button", { name: "Add rule" }).last().click();
  await expect(page.getByText("Fill in at least one condition.")).toBeVisible();
  await expect(page.getByLabel("Higher monthly cost than")).toBeDisabled();
  await expect(page.getByRole("link", { name: "price list", exact: true })).toBeVisible();

  await page.getByLabel("More vCPUs per VM than").fill("8");
  await page.getByLabel("Windows 2025 (Images)").check();
  await page.getByRole("button", { name: "Add rule" }).last().click();
  const row = page.getByRole("row", { name: /Large VMs/ });
  await expect(row).toContainText("VMs with more than 8 vCPUs; new VMs from Windows 2025");
  await expect(row).toContainText("Approvers of the tenant");
  expect(await core.lastBody("POST", "/approval-rules")).toEqual({
    ...RULE,
    maxCpus: 8,
    templateIds: ["tpl-1"],
  });

  await core.post("/api/v1/price-lists", { effectiveFrom: "2026-01-01", currency: "EUR" });
  await rowAction(page, "Large VMs", "Edit");
  await page.getByLabel("Higher monthly cost than").fill("200");
  await page.getByLabel("Windows 2025 (Images)").uncheck();
  await page.getByLabel("Who approves").selectOption("PLATFORM");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("requests that cost more than €200.00 per month");
  await expect(row).toContainText("Platform administrators");

  await rowAction(page, "Large VMs", "Delete");
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.getByText("No approval rules yet")).toBeVisible();
});

test("a large new VM waits, with a note, and can be cancelled", async ({ page, core }) => {
  await asUser(core);
  await addRule(core);
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  for (let step = 0; step < 2; step++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("spinbutton").first().fill("8");
  await expect(page.getByText("8 vCPUs, more than 3 need approval")).toBeVisible();
  for (let step = 0; step < 4; step++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Note for the approver (optional)").fill("Load test");
  await page.getByRole("button", { name: "Request approval" }).click();
  await openRequest(page, "New VM web-1");
  expect(await core.lastBody("POST", "/vms")).toMatchObject({ approval_note: "Load test" });
  await expect(page.getByText("Load test")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);

  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Cancel the request" }).click();
  await expect(page.getByText("Cancelled")).toBeVisible();
  await page.getByRole("link", { name: "VMs", exact: true }).click();
  await expect(page.getByText(/No VMs yet/)).toBeVisible();
  await page.getByRole("link", { name: "My requests" }).click();
  await expect(page.getByRole("row", { name: /New VM web-1.*8 vCPUs.*Cancelled/ })).toBeVisible();
});

test("a resize waits when its rule came after the form was opened", async ({ page, core }) => {
  await asUser(core);
  await core.create("/vms", { ...SMALL, name: "web-1", status: "STOPPED" });
  await page.goto("/tenant/vms");
  await rowAction(page, "web-1", "Resize");
  await page.getByRole("spinbutton").first().fill("8");
  await expect.poll(() => core.count("POST", "/cost-estimates")).toBe(1);
  await addRule(core);
  await page.getByRole("button", { name: "Resize", exact: true }).last().click();
  await openRequest(page, "Resize of web-1");
  await expect(page.getByText("Before: 2 vCPUs, 4 GB memory, 20 GB storage")).toBeVisible();
  await expect(page.getByText("After: 8 vCPUs, 4 GB memory, 20 GB storage")).toBeVisible();
});

test("a disk waits", async ({ page, core }) => {
  await asUser(core);
  const vm = await core.create("/vms", { ...SMALL, name: "web-1" });
  await addRule(core, { maxCpus: null, maxStorageGb: 100 });
  await page.goto(`/tenant/vms/${vm.id}`);
  await page.getByRole("button", { name: "Add disk" }).click();
  await page.getByRole("spinbutton").fill("200");
  await expect(page.getByText("220 GB of storage, more than 100 need approval")).toBeVisible();
  await page.getByRole("button", { name: "Request approval" }).click();
  await openRequest(page, "New disk for web-1");
});

test("a blueprint waits as one request, without its password", async ({ page, core }) => {
  await asUser(core);
  await addRule(core);
  const input = { required: true, secret: false, options: [] };
  await core.create("/blueprints", {
    name: "web-shop",
    definition: "",
    inputs: [
      { ...input, name: "servers", type: "integer", title: "Web servers" },
      { ...input, name: "password", type: "string", title: "Password", secret: true },
    ],
  });
  await page.goto("/tenant/blueprints");
  await page.getByRole("button", { name: "Deploy" }).click();
  await page.getByLabel("Web servers").fill("2");
  await page.getByLabel("Password").first().fill("hunter2");
  await expect.poll(() => core.count("POST", "/cost-estimates")).toBe(1);
  expect(await core.lastBody("POST", "/cost-estimates")).not.toHaveProperty("stackName");
  // A name that is not valid yet would make the estimate fail.
  await page.getByLabel("Stack name").fill("shop-");
  await page.getByLabel("Stack name").fill("shop");
  await expect(page.getByText(/^shop-1 would have/)).toBeVisible();
  expect(await core.lastBody("POST", "/cost-estimates")).toMatchObject({ stackName: "shop" });
  await page.getByRole("button", { name: "Request approval" }).click();
  await openRequest(page, "New stack shop");
  await expect(page.getByText("shop-2", { exact: true })).toBeVisible();
  await expect(page.getByText("hunter2")).toHaveCount(0);
});

test("a later expiry date waits, and an earlier one does not", async ({ page, core }) => {
  await core.post("/api/v1/tenants", { name: "Example" });
  await page.goto(`/system/tenants/${TENANT}`);
  await page.getByRole("button", { name: "Leases" }).click();
  await page.getByLabel("Renewals without approval").fill("0");
  await page.getByLabel("Who approves later renewals").selectOption("PLATFORM");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Lease rules saved.")).toBeVisible();
  const rules = await core.lastBody("PUT", `/lease-rules/${TENANT}`);
  expect(rules).toMatchObject({ renewalsWithoutApproval: 0, renewalApprover: "PLATFORM" });

  await asUser(core);
  await page.request.put(`http://localhost:4180/api/v1/lease-rules/${TENANT}`, { data: rules });
  const inTenDays = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
  await core.create("/vms", { ...SMALL, name: "web-1", expires_at: inTenDays });
  await page.goto("/tenant/vms");
  await rowAction(page, "web-1", "Change expiry date");
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove date" })).toHaveCount(0);
  await page.getByRole("button", { name: "30 days" }).click();
  await expect(page.getByText("Every later date needs approval")).toBeVisible();
  await page.getByRole("button", { name: "Request approval" }).click();
  await openRequest(page, "Later expiry date for VM web-1");
  await expect(page.getByText("New date")).toBeVisible();
});

test("an approver sees what waits, and approves once the quota allows it", async ({
  page,
  core,
}) => {
  await core.post("/test/approval-requests", REQUEST);
  await core.post("/test/quota", { cpus: 8 });
  await page.goto("/tenant/vms");
  await page.getByRole("link", { name: "Approvals 1" }).click();
  await expect(page.getByRole("row", { name: /db-1.*Alex.*€180\.00.*Waiting/ })).toBeVisible();
  await page.getByRole("link", { name: "New VM db-1" }).click();
  await expect(page.getByText("For the new shop")).toBeVisible();
  await expect(page.getByText("16 vCPUs, more than 8 need approval")).toBeVisible();

  await page.getByRole("button", { name: "Approve" }).click();
  const dialogApprove = page.getByRole("button", { name: "Approve" }).last();
  await dialogApprove.click();
  await expect(page.getByText("The tenant has no vCPUs left in its quota")).toBeVisible();
  await core.post("/test/quota", { cpus: 32 });
  await dialogApprove.click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Approvals", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open db-1" }).click();
  await expect(page).toHaveURL(/\/tenant\/vms\/.+/);
});

test("the platform rejects a request of any tenant with a reason", async ({ page, core }) => {
  await core.post("/test/approval-requests", {
    ...REQUEST,
    tenantId: "tenant-2",
    tenantName: "Acme",
    approver: "PLATFORM",
  });
  await page.goto("/system/approvals");
  await expect(page.getByRole("row", { name: /db-1.*Acme.*Alex/ })).toBeVisible();
  await page.getByRole("link", { name: "New VM db-1" }).click();
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("button", { name: "Reject" }).last()).toBeDisabled();
  await page.getByLabel("Reason").fill("Use the shared database");
  await page.getByRole("button", { name: "Reject" }).last().click();
  await expect(page.getByText("Rejected")).toBeVisible();
  await expect(page.getByText("Use the shared database")).toBeVisible();
  await page.getByRole("link", { name: "Back to approvals" }).click();
  await expect(page.getByText("Nothing waits for approval.")).toBeVisible();
});

test("users who cannot approve have no inbox", async ({ page, core }) => {
  await asUser(core);
  await page.goto("/tenant/requests");
  await expect(page.getByText("None of your requests needed approval so far.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Approvals" })).toHaveCount(0);
});

test("Core has no approvals", async ({ page, core }) => {
  await core.reset();
  await page.goto("/tenant/vms");
  await expect(page.getByRole("link", { name: "Tasks" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My requests" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Approvals" })).toHaveCount(0);
  await page.goto(`/system/tenants/${TENANT}`);
  await expect(page.getByRole("button", { name: "Audit logs" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approvals" })).toHaveCount(0);
});
