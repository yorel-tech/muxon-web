import { expect, test } from "./console";

// The API of Core cannot serve the networking pages yet. Turn this around when they join the menu.
test("lists stacks in the menu, but no networking pages yet", async ({ page }) => {
  await page.goto("/tenant/stacks");
  await expect(page.getByRole("link", { name: "Stacks", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "VPCs", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Floating IPs", exact: true })).toHaveCount(0);

  await page.goto("/system/datacenters");
  await expect(page.getByRole("link", { name: "Datacenters", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Networking", exact: true })).toHaveCount(0);
});
