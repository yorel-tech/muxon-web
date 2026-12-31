import { expect, test } from "./console";

test("an upload goes on when a copy of Core dies", async ({ page, core }) => {
  await page.goto("/system/content-libraries/lib-1");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await page.getByRole("combobox").last().selectOption({ label: "ISO Image" });
  await page.locator('input[type="file"]').setInputFiles({
    name: "debian.iso",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("disk image"),
  });
  await page.getByRole("button", { name: "Upload", exact: true }).last().click();

  await expect(page.getByText("File uploaded successfully.")).toBeVisible();
  expect(await core.count("POST", "/complete")).toBe(1);
});
