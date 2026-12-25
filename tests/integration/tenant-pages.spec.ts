import { expect, TENANT, test } from "./console";

test.beforeEach(async ({ core }) => {
  // The user belongs to two tenants, and "Example" is the one that is open.
  await core.post("/api/v1/tenants", { id: "tenant-0", name: "other" });
  await core.post("/api/v1/tenants", {
    id: TENANT,
    name: "Example",
    settings: { quotas: { vms: 12 } },
  });
});

test("lists the users of the open tenant", async ({ page, core }) => {
  await core.create("/users", { display_name: "Ada Lovelace" });
  await core.post("/api/v1/tenants/tenant-0/users", { display_name: "Someone Else" });

  await page.goto("/tenant/users");

  await expect(page.getByText("Ada Lovelace")).toBeVisible();
  await expect(page.getByText("Someone Else")).toHaveCount(0);
});

test("shows the quotas of the open tenant", async ({ page }) => {
  await page.goto("/tenant/administration");

  await expect(page.getByText("12", { exact: true })).toBeVisible();
});
