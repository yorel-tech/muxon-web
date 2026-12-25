import { expect, rowAction, test } from "./console";

test("creates a local account and leaves directory accounts alone", async ({ page, core }) => {
  await core.post("/test/accounts", { username: "grace", source: "directory", enabled: true });
  await page.goto("/system/accounts");
  await expect(page.getByRole("cell", { name: "grace", exact: true })).toBeVisible();
  await expect(page.getByTitle("Actions for grace")).toHaveCount(0);

  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Username").fill("ada");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Last name").fill("Lovelace");
  await page.getByLabel("Password", { exact: true }).fill("Secret-123");
  await page.getByRole("button", { name: "Create account" }).last().click();

  await expect(page.getByRole("cell", { name: "ada", exact: true })).toBeVisible();
  expect(await core.lastBody("POST", "/accounts")).toMatchObject({
    username: "ada",
    temporary: true,
  });

  await rowAction(page, "ada", "Disable");
  await expect(page.getByRole("cell", { name: "Disabled" })).toBeVisible();
});

test("connects a directory and gives a group a built-in role", async ({ page, core }) => {
  await core.post("/api/v1/tenants", { name: "Example" });
  await page.goto("/system/idps");
  await page.getByRole("button", { name: "Connect a directory" }).click();
  await page.getByPlaceholder("ldaps://dc.example.com").fill("ldaps://dc.example.com");
  await page.getByPlaceholder(/CN=muxon,OU=Service/).fill("cn=muxon,dc=example,dc=com");
  await page.locator("input[type=password]").fill("Secret-123");
  await page.getByPlaceholder("OU=Users,DC=example,DC=com").fill("ou=people,dc=example,dc=com");
  await page.getByPlaceholder("OU=Groups,DC=example,DC=com").fill("ou=groups,dc=example,dc=com");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByRole("status")).toHaveText("Connected and signed in to the directory");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.getByRole("button", { name: "Add group role" }).click();
  const selects = page.getByRole("combobox");
  await selects.nth(0).selectOption("/ops");
  await selects.nth(2).selectOption({ label: "Example" });
  // A custom role of the tenant is not offered to groups.
  await expect(selects.nth(3).locator("option", { hasText: "tenant:admin" })).toHaveCount(1);
  await expect(selects.nth(3).locator("option", { hasText: "Auditor" })).toHaveCount(0);
  await selects.nth(3).selectOption("tenant:admin");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("cell", { name: "tenant:admin" })).toBeVisible();
});
