import { expect, test } from "./console";

test("opens the networking pages from the menu", async ({ page }) => {
  await page.goto("/tenant/stacks");
  for (const [name, path] of [
    ["VPCs", "/tenant/vpcs"],
    ["Floating IPs", "/tenant/floating-ips"],
  ]) {
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }

  await page.goto("/system/datacenters");
  await page.getByRole("link", { name: "Networking", exact: true }).click();
  await expect(page).toHaveURL(/\/system\/networking$/);
  await expect(page.getByRole("heading", { name: "Networking", exact: true })).toBeVisible();
});
