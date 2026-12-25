import { expect, TENANT, test } from "./console";

test.beforeEach(async ({ core }) => {
  // The user belongs to two tenants, and "Example" is the one that is open.
  await core.post("/api/v1/tenants", { id: "tenant-0", name: "other" });
  await core.post("/api/v1/tenants", { id: TENANT, name: "Example" });
});

test("lists the users of the open tenant", async ({ page, core }) => {
  await core.create("/users", { display_name: "Ada Lovelace" });
  await core.post("/api/v1/tenants/tenant-0/users", { display_name: "Someone Else" });

  await page.goto("/tenant/users");

  await expect(page.getByText("Ada Lovelace")).toBeVisible();
  await expect(page.getByText("Someone Else")).toHaveCount(0);
});

test("shows the quotas of the open tenant in each datacenter", async ({ page, core }) => {
  await core.create("/datacenters", {
    datacenter: { id: "dc-2", name: "Oslo" },
    access: true,
    limits: { maxVms: 12, maxCpus: 0, storageClassLimitsGb: { fast: 100 } },
  });

  await page.goto("/tenant/administration");

  const oslo = page.getByRole("region", { name: "Oslo" });
  await expect(oslo.getByText("12", { exact: true })).toBeVisible();
  await expect(oslo.getByText("0", { exact: true })).toBeVisible();
  await expect(oslo.getByText("Unlimited")).toHaveCount(2);
  await expect(oslo.getByText("Storage by class: fast 100 GB")).toBeVisible();
  // The grant the stand-in starts with sets no limits.
  await expect(page.getByRole("region", { name: "Frankfurt" }).getByText("Unlimited")).toHaveCount(
    4
  );
});
