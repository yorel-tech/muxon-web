import { expect, test, type Core } from "./console";

const FINGERPRINT = Array(32).fill("AB").join(":");

const node = (name: string, rest: object = {}) => ({
  node: name,
  endpoint: `https://${name}:8006`,
  online: true,
  inUse: false,
  ...rest,
});

const addCluster = (core: Core) =>
  core.post("/api/v1/providers", {
    name: "Main site",
    endpoint: "https://pve1:8006",
    nodes: [node("pve1", { inUse: true }), node("pve2", { fingerprint: FINGERPRINT })],
  });

test("adds another node of the cluster after its certificate is trusted", async ({
  page,
  core,
}) => {
  const provider = await addCluster(core);
  await page.goto(`/system/providers/${provider.id}`);
  const addresses = page.getByRole("list", { name: "Addresses" });
  await expect(addresses.getByRole("listitem")).toHaveText(["https://pve1:8006"]);
  await expect(page.getByRole("button", { name: "pve1", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "pve2", exact: true }).click();
  await page.getByRole("button", { name: "Add address" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(FINGERPRINT);
  await expect(addresses.getByRole("listitem")).toHaveCount(1);

  await page.getByRole("button", { name: "It matches, trust it" }).click();
  await expect(addresses.getByRole("listitem")).toHaveText([
    "https://pve1:8006",
    "https://pve2:8006",
  ]);
  expect(await core.lastBody("PATCH", `/providers/${provider.id}`)).toEqual({
    additionalEndpoints: [{ endpoint: "https://pve2:8006", tlsFingerprint: FINGERPRINT }],
  });

  await page.getByRole("button", { name: "Remove https://pve2:8006" }).click();
  await expect(addresses.getByRole("listitem")).toHaveCount(1);
});

test("says why an address of another cluster is refused", async ({ page, core }) => {
  const provider = await addCluster(core);
  await page.goto(`/system/providers/${provider.id}`);

  await page.getByLabel("Another address").fill("https://other:8006");
  await page.getByRole("button", { name: "Add address" }).click();

  await expect(page.getByText("does not belong to the Proxmox cluster")).toBeVisible();
});

test("shows the addresses without a form to those who may only look", async ({ page, core }) => {
  const provider = await addCluster(core);
  await core.reset({ readOnly: true });
  const again = await addCluster(core);
  expect(again.id).not.toBe(provider.id);
  await page.goto(`/system/providers/${again.id}`);

  await expect(page.getByRole("list", { name: "Addresses" })).toContainText("https://pve1:8006");
  await expect(page.getByLabel("Another address")).toHaveCount(0);
});
