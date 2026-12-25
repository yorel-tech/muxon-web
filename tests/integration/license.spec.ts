import type { EnterpriseLicense } from "@/lib/license";
import { expect, test } from "./console";

const ACTIVE: EnterpriseLicense = {
  state: "ACTIVE",
  readOnly: false,
  problem: null,
  licenseId: "L-1",
  customer: "Example GmbH",
  edition: "enterprise",
  socketsLicensed: 8,
  socketsUsed: 3,
  issuedOn: "2026-01-01",
  expiresOn: "2099-12-31",
  graceEndsAt: null,
  uploadedAt: "2026-01-02T10:00:00Z",
  uploadedBy: "admin",
  nodes: [
    { name: "pve-1", provider: "Main site", sockets: 2 },
    { name: "kvm-1", provider: "Lab", sockets: null },
  ],
};

const MISSING: EnterpriseLicense = {
  ...ACTIVE,
  state: "MISSING",
  readOnly: true,
  licenseId: null,
  customer: null,
  edition: null,
  socketsLicensed: null,
  issuedOn: null,
  expiresOn: null,
  uploadedAt: null,
  uploadedBy: null,
};

test("shows the license and the sockets of each node", async ({ page, core }) => {
  await core.reset({ license: ACTIVE });
  await page.goto("/system/license");
  await expect(page.getByText("Example GmbH")).toBeVisible();
  await expect(page.getByText("3 of 8")).toBeVisible();
  await expect(page.getByRole("row", { name: /pve-1/ })).toContainText("2");
  await expect(page.getByRole("row", { name: /kvm-1/ })).toContainText("counted as 1");
});

test("installs a license, and the warning goes away", async ({ page, core }) => {
  await core.reset({ license: MISSING });
  await page.goto("/system/datacenters");
  await expect(page.getByText("No license is installed.")).toBeVisible();
  await page.getByRole("link", { name: "View license" }).click();
  await page.getByRole("button", { name: "Install license" }).click();

  const install = page.getByRole("button", { name: "Install", exact: true });
  await expect(install).toBeDisabled();
  await page.getByLabel("License text").fill("holiday photo");
  await install.click();
  await expect(page.getByText("This is not a Muxon license file")).toBeVisible();

  const file = JSON.stringify(ACTIVE);
  await page
    .getByLabel("License file")
    .setInputFiles({ name: "example.lic", mimeType: "", buffer: Buffer.from(file) });
  await install.click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();
  expect(await core.lastBody("PUT", "/enterprise/license")).toEqual({ license: file });

  await page.getByRole("link", { name: "Datacenters", exact: true }).click();
  await expect(page).toHaveURL(/datacenters/);
  await expect(page.getByRole("link", { name: "View license" })).toHaveCount(0);
});

test("has no license page or warning in the Core edition", async ({ page, core }) => {
  await core.reset();
  await page.goto("/system/license");
  await expect(page.getByText("Muxon Core needs no license.")).toBeVisible();
  await expect(page.getByRole("link", { name: "License", exact: true })).toHaveCount(0);
});
