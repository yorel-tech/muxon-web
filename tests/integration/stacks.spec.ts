import { expect, rowAction, test } from "./console";

test("creates, renames and deletes a stack", async ({ page }) => {
  await page.goto("/tenant/stacks");
  await page.getByRole("button", { name: "Create stack" }).click();
  await page.getByRole("button", { name: "Create stack" }).last().click();
  await expect(page.getByText("Enter a name.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("shop");
  await page.getByRole("button", { name: "Create stack" }).last().click();

  await rowAction(page, "shop", "Edit");
  await page.getByLabel("Name", { exact: true }).fill("web-shop");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("link", { name: "web-shop" }).click();
  await expect(page.getByText("No VMs in this stack yet")).toBeVisible();

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete stack" }).click();
  await expect(page).toHaveURL(/\/tenant\/stacks$/);
  await expect(page.getByText("No stacks yet")).toBeVisible();
});

test("creates a VM in a stack and a subnet, and finds it on the stack", async ({ page, core }) => {
  const stack = await core.create("/datacenters/dc-1/stacks", { name: "shop" });
  const vpc = await core.create("/vpcs", { name: "production", cidr: "10.0.0.0/16" });
  const subnet = await core.create(`/vpcs/${vpc.id}/subnets`, {
    name: "web",
    cidr: "10.0.0.0/24",
    gatewayIp: "10.0.0.1",
    datacenterId: "dc-1",
    public: false,
  });
  const group = await core.create(`/vpcs/${vpc.id}/security-groups`, { name: "web-servers" });

  // The first look shows the subnet as pending, and pending subnets are not offered to VMs.
  await page.goto(`/tenant/vpcs/${vpc.id}`);
  await expect(page.getByRole("row", { name: /web/ })).toBeVisible();

  await page.goto("/tenant/vms");
  await page.getByRole("button", { name: "Create VM" }).click();
  await page.getByPlaceholder("my-vm").fill("web-1");
  await page.getByLabel("Stack (optional)").selectOption({ label: "shop" });
  const next = page.getByRole("button", { name: "Next" });
  for (let step = 0; step < 4; step++) await next.click();

  await page
    .getByLabel("Network", { exact: true })
    .selectOption({ label: "production / web (10.0.0.0/24)" });
  await page.getByLabel("web-servers").check({ force: true });
  await page.getByLabel("IP allocation").selectOption({ label: "Static" });
  await page.getByLabel("IP address").fill("10.0.9.20");
  await next.click();
  await expect(page.getByText("Enter an IP address inside 10.0.0.0/24.")).toBeVisible();
  await page.getByLabel("IP address").fill("10.0.0.20");
  await next.click();
  await next.click();
  await expect(page.getByText("production / web")).toBeVisible();
  await page.getByRole("button", { name: "Create VM" }).last().click();
  await expect(page.getByRole("link", { name: "web-1" })).toBeVisible();

  expect(await core.lastBody("POST", "/vms")).toMatchObject({
    stackId: stack.id,
    spec: {
      network: {
        nics: [
          {
            isPrimary: true,
            subnetId: subnet.id,
            securityGroupIds: [group.id],
            ip_allocation: "static",
            ip_address: "10.0.0.20",
          },
        ],
      },
    },
  });

  await page.goto(`/tenant/stacks/dc-1/${stack.id}`);
  await expect(page.getByRole("link", { name: "web-1" })).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete stack" }).click();
  await expect(page.getByText("Stack has active VMs")).toBeVisible();
});
