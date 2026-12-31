import type { EnterpriseLicense } from "@/lib/license";
import type { Page } from "@playwright/test";
import { TENANT, expect, test } from "./console";

const ENTERPRISE: EnterpriseLicense = {
  state: "ACTIVE",
  readOnly: false,
  problem: null,
  licenseId: "L-1",
  customer: "Example",
  edition: "enterprise",
  socketsLicensed: 4,
  socketsUsed: 1,
  issuedOn: "2026-01-01",
  expiresOn: "2099-12-31",
  graceEndsAt: null,
  uploadedAt: null,
  uploadedBy: null,
  nodes: [],
};
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY + 60 * 60 * 1000).toISOString();
const VM = { spec: { compute: { cpus: 1, memorySizeMb: 1024 } } };

/** Days between now and the date in the last request. */
const daysAhead = (body: unknown, field: string) =>
  Math.round((Date.parse((body as Record<string, string>)[field]) - Date.now()) / DAY);

async function vmAction(page: Page, vm: string, action: string) {
  await page
    .getByRole("row", { name: new RegExp(vm) })
    .getByTitle(/^Actions for /)
    .click();
  await page.getByRole("button", { name: action }).click();
}

test("sets, moves and removes the date of a VM", async ({ page, core }) => {
  await core.create("/vms", { ...VM, name: "web-1" });
  await page.goto("/tenant/vms");
  await vmAction(page, "web-1", "Set expiry date");
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Expires in [67] days/)).toBeVisible();
  expect(daysAhead(await core.lastBody("PUT", "/lease"), "expiresAt")).toBe(7);

  await page.getByRole("link", { name: "web-1" }).click();
  await expect(page.getByText(/This VM expires on/)).toBeVisible();
  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Change expiry date" }).click();
  await page.getByRole("button", { name: "Remove date" }).click();
  await expect(page.getByText("Never", { exact: true })).toBeVisible();
});

test("marks an expired VM", async ({ page, core }) => {
  await core.create("/vms", { ...VM, name: "old", expires_at: inDays(-2) });
  await core.create("/vms", { ...VM, name: "fresh", expires_at: inDays(60) });
  await page.goto("/tenant/vms");
  await expect(page.getByRole("row", { name: /old/ }).getByText("Expired")).toBeVisible();
  await expect(page.getByRole("row", { name: /fresh/ }).getByText(/Expire/)).toHaveCount(0);
});

test("a stack gives its date to its VMs", async ({ page, core }) => {
  await page.goto("/tenant/stacks");
  await page.getByRole("button", { name: "Create stack" }).click();
  await page.getByLabel("Name", { exact: true }).fill("shop");
  await page.getByRole("button", { name: "30 days" }).click();
  await page.getByRole("button", { name: "Create stack" }).last().click();
  await page.getByRole("link", { name: "shop" }).click();
  expect(daysAhead(await core.lastBody("POST", "/stacks"), "expiresAt")).toBe(30);

  await page.waitForURL(/\/stacks\/dc-1\/.+/);
  const stackId = page.url().split("/").at(-1);
  await core.create("/vms", { ...VM, name: "web-1", stackId });
  await page.getByRole("button", { name: "Change expiry date" }).click();
  await page.getByRole("button", { name: "7 days", exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Then its VMs are stopped/)).toBeVisible();
  await expect(page.getByRole("row", { name: /web-1/ }).getByText(/Expires in/)).toBeVisible();

  await page.getByRole("link", { name: "web-1" }).click();
  await expect(page.getByText("Set on its stack")).toBeVisible();
  await page.getByRole("button", { name: "Actions" }).click();
  await expect(page.getByRole("button", { name: "Attach ISO" })).toBeVisible();
  await expect(page.getByRole("button", { name: /expiry date/ })).toHaveCount(0);
});

test("sends the date of a new VM", async ({ page, core }) => {
  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  await page.getByRole("button", { name: "30 days" }).click();
  for (let step = 0; step < 6; step++) await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Expires:")).toBeVisible();
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "web-1" })).toBeVisible();
  expect(daysAhead(await core.lastBody("POST", "/vms"), "expires_at")).toBe(30);
});

test("an administrator sets the rules, and users see them", async ({ page, core }) => {
  await core.reset({ license: ENTERPRISE });
  await core.create("/vms", { ...VM, name: "web-1" });
  await page.goto(`/system/tenants/${TENANT}`);
  await page
    .getByRole("button", { name: "Leases" })
    .or(page.getByRole("tab", { name: "Leases" }))
    .click();
  await page.getByLabel("Longest length in days").fill("60");
  await page.getByLabel("Number of renewals").fill("0");
  await page.getByLabel("Delete expired VMs after days").fill("14");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("This cannot be undone.")).toBeVisible();
  expect(await core.lastBody("PUT", `/lease-rules/${TENANT}`)).toBeUndefined();
  await page.getByRole("button", { name: "Turn on deletion" }).click();
  await expect(page.getByText("Lease rules saved.")).toBeVisible();
  expect(await core.lastBody("PUT", `/lease-rules/${TENANT}`)).toEqual({
    defaultDays: null,
    maxDays: 60,
    maxRenewals: 0,
    deleteAfterDays: 14,
    renewalsWithoutApproval: null,
    renewalApprover: null,
  });

  await page.getByRole("button", { name: "Apply to existing VMs" }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.getByText("1 VM or stack got an expiry date.")).toBeVisible();

  await page.goto("/tenant/vms");
  await vmAction(page, "web-1", "Change expiry date");
  await expect(page.getByText("At most 60 days from now.")).toBeVisible();
  await expect(page.getByRole("button", { name: "90 days" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove date" })).toHaveCount(0);
  await page.getByLabel("Expires", { exact: true }).fill("2099-01-01T00:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/moved as often as this tenant allows/)).toBeVisible();
});

test("Core has no lease rules", async ({ page, core }) => {
  await core.reset();
  await page.goto(`/system/tenants/${TENANT}`);
  await expect(page.getByRole("button", { name: "Audit logs" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Leases" })).toHaveCount(0);
});
