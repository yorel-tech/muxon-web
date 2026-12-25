import { expect, test } from "./console";

test("gives the filter the same width on every list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of [
    "/system/datacenters",
    "/system/networking",
    "/tenant/vms",
    "/tenant/vpcs",
    "/tenant/floating-ips",
    "/tenant/stacks",
  ]) {
    await page.goto(path);
    const filter = page.getByRole("textbox", { name: /^Search / }).first();
    await expect(filter, path).toBeVisible();
    expect((await filter.boundingBox())?.width, path).toBe(448);
  }
});

test("finds VPCs by the fields that the filter names", async ({ page, core }) => {
  await core.create("/vpcs", { name: "production", cidr: "10.0.0.0/16", description: "Web shop" });
  await core.create("/vpcs", { name: "staging", cidr: "10.1.0.0/16" });
  await page.goto("/tenant/vpcs");
  const filter = page.getByPlaceholder("Search by name, IPv4 range or description");
  const production = page.getByRole("link", { name: "production" });
  const staging = page.getByRole("link", { name: "staging" });
  await expect(staging).toBeVisible();

  for (const query of ["PROD", "10.0.", "web shop"]) {
    await filter.fill(query);
    await expect(production).toBeVisible();
    await expect(staging).toBeHidden();
  }
  await filter.fill("nothing");
  await expect(page.getByText("No VPCs match this filter")).toBeVisible();
});
