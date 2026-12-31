import type { Page } from "@playwright/test";
import { ACTIVE_LICENSE, TENANT, expect, rowAction, test, type Core } from "./console";

const DEFINITION = `formatVersion: 1
inputs:
  highAvailability:
    type: boolean
    title: High availability
    default: false
  replicas:
    type: integer
    title: Replicas
    default: 2
  domain:
    type: string
    title: Domain
resources:
  web:
    type: vm
`;
const FORM = {
  sections: [{ title: "Name", description: "How users reach it", inputs: ["domain"] }],
  conditions: [{ input: "replicas", when: "highAvailability", equalTo: true }],
};
const PLATFORM = "/api/v1/published-blueprints";

/** A blueprint of the platform that all tenants are offered. */
async function publish(core: Core, draft: object = {}) {
  const { id } = await core.post(PLATFORM, {
    name: "web-shop",
    definition: DEFINITION,
    form: FORM,
    ...draft,
  });
  await core.post(`${PLATFORM}/${id}/versions`, { revision: 1, notes: "First version" });
  await core.put(`${PLATFORM}/${id}/sharing`, { allTenants: true, tenantIds: [] });
  return id;
}

const saveDraft = async (page: Page) => {
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("button", { name: "Discard changes" })).toHaveCount(0);
};

test.beforeEach(({ core }) => core.reset({ license: ACTIVE_LICENSE }));

test("the platform creates, publishes and shares a blueprint", async ({ page, core }) => {
  await core.post("/api/v1/tenants", { name: "Acme" });
  await page.goto("/system/dashboard");
  await page.getByRole("link", { name: "Published blueprints" }).click();
  await expect(page.getByText("No published blueprints yet")).toBeVisible();
  await page.getByRole("button", { name: "New published blueprint" }).click();
  await page.getByLabel("Name", { exact: true }).fill("web-shop");
  await page.getByRole("button", { name: "Create draft" }).click();

  await expect(page.getByText("Nothing is offered yet")).toBeVisible();
  await page.getByLabel("Definition").fill(DEFINITION);
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();
  await saveDraft(page);

  // The form follows the inputs of the saved definition.
  await page.getByRole("button", { name: "Add section" }).click();
  await page.getByLabel("Section 1", { exact: true }).fill("Size");
  await page.getByLabel("Section of Replicas").selectOption({ label: "Size" });
  await expect(page.getByLabel("When Domain is shown")).toBeDisabled();
  await page.getByLabel("When Replicas is shown").selectOption("highAvailability");
  await page.getByLabel("High availability is", { exact: true }).selectOption("true");
  await page.getByRole("button", { name: "Preview form" }).click();
  const preview = page.getByRole("dialog");
  await expect(preview.getByLabel("Replicas")).toHaveCount(0);
  await preview.getByLabel("High availability").selectOption("true");
  await expect(preview.getByRole("region", { name: "Size" }).getByLabel("Replicas")).toBeVisible();
  await preview.getByRole("button", { name: "Done" }).click();

  await page.getByLabel("Delete the VM").uncheck({ force: true });
  await expect(page.getByText(/the VMs use the quota of the tenant/)).toBeVisible();
  await saveDraft(page);
  expect(await core.lastBody("PUT", "")).toMatchObject({
    revision: 2,
    form: {
      sections: [{ title: "Size", inputs: ["replicas"] }],
      conditions: [{ input: "replicas", when: "highAvailability", equalTo: true }],
    },
    allowedActions: ["RESIZE", "DISKS", "NETWORK_CARDS", "SNAPSHOTS", "ISO", "PUBLISH_TEMPLATE"],
  });

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText(/not shared with a tenant yet/)).toBeVisible();
  await page.getByLabel("What is new (optional)").fill("First version");
  await page.getByRole("button", { name: "Publish", exact: true }).last().click();
  await expect(page.getByText("Version 1 is offered")).toBeVisible();
  expect(await core.lastBody("POST", "/versions")).toEqual({ revision: 3, notes: "First version" });

  await page.getByRole("button", { name: "Sharing" }).click();
  await page.getByLabel("Acme").check({ force: true });
  await page.getByRole("button", { name: "Save sharing" }).click();
  await expect(page.getByText("Sharing saved.")).toBeVisible();
  await page.getByRole("link", { name: "Back to published blueprints" }).click();
  await expect(
    page.getByRole("row", { name: /web-shop.*Version 1.*Published.*1 tenant/ })
  ).toBeVisible();
});

test("a version is compared, retired and brought back", async ({ page, core }) => {
  const id = await publish(core);
  await page.goto(`/system/published-blueprints/${id}`);
  await page.getByLabel("Definition").fill(DEFINITION.replace("default: 2", "default: 3"));
  await saveDraft(page);
  await page.getByRole("button", { name: "Versions" }).click();
  await rowAction(page, "Version 1", "Compare with the draft");
  await expect(page.getByText("- default: 2")).toBeVisible();
  await expect(page.getByText("+ default: 3")).toBeVisible();
  await page.keyboard.press("Escape");

  await rowAction(page, "Version 1", "Retire");
  await page.getByRole("button", { name: "Retire", exact: true }).last().click();
  await expect(page.getByText("Nothing is offered yet")).toBeVisible();
  await rowAction(page, "Version 1", "Bring back");
  await page.getByRole("button", { name: "Bring back", exact: true }).last().click();
  await expect(page.getByText("Version 1 is offered")).toBeVisible();
});

test("a draft that someone else saved keeps the text that was typed", async ({ page, core }) => {
  const id = await publish(core);
  await page.goto(`/system/published-blueprints/${id}`);
  await page.getByLabel("Description (optional)", { exact: true }).fill("Mine");
  await core.put(`${PLATFORM}/${id}`, {
    name: "web-shop",
    description: "Theirs",
    definition: DEFINITION,
    revision: 1,
  });
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/saved in the meantime by Alex/)).toBeVisible();
  const description = page.getByLabel("Description (optional)", { exact: true });
  await expect(description).toHaveValue("Mine");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(description).toHaveValue("Theirs");
});

test("a tenant publishes a copy of its own blueprint", async ({ page, core }) => {
  await core.create("/blueprints", { name: "lamp", definition: DEFINITION, inputs: [] });
  await page.goto("/tenant/published-blueprints");
  await page.getByRole("button", { name: "New published blueprint" }).click();
  await page.getByLabel("Start from").selectOption({ label: "lamp" });
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("lamp");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByLabel("Definition")).toHaveValue(DEFINITION);
  await expect(page.getByRole("button", { name: "Sharing" })).toHaveCount(0);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).last().click();
  await expect(page.getByText("Version 1 is offered")).toBeVisible();

  await page.getByRole("link", { name: "Blueprints", exact: true }).click();
  const offered = page.getByRole("region", { name: "Published blueprints" });
  await expect(offered.getByRole("row", { name: /lamp.*1.*This tenant/ })).toBeVisible();
});

test("a user deploys it with a conditional input, and cannot do what is closed", async ({
  page,
  core,
}) => {
  const id = await publish(core, { allowedActions: ["SNAPSHOTS"] });
  await page.goto("/tenant/blueprints");
  await expect(page.getByRole("row", { name: /web-shop.*First version.*Platform/ })).toBeVisible();
  await page.getByRole("button", { name: "Deploy web-shop" }).click();
  await page.getByLabel("Stack name").fill("shop");
  await expect(page.getByRole("region", { name: "Name" })).toContainText("How users reach it");
  await page.getByLabel("Domain").fill("invalid");
  await expect(page.getByLabel("Replicas")).toHaveCount(0);
  await page.getByLabel("High availability").selectOption("true");
  await page.getByLabel("Replicas").fill("5");
  await page.getByLabel("High availability").selectOption("false");
  await expect(page.getByLabel("Replicas")).toHaveCount(0);
  await page.getByRole("button", { name: "Deploy", exact: true }).click();
  await expect(
    page.getByText("inputs.domain does not match the pattern of the blueprint", { exact: true })
  ).toBeVisible();
  await page.getByLabel("Domain").fill("shop.example");
  await page.getByRole("button", { name: "Deploy", exact: true }).click();
  await expect(page.getByText("The VMs are being created.")).toBeVisible();
  expect(await core.lastBody("POST", "/deploy")).toEqual({
    version: 1,
    tenantDatacenterGrantId: "grant-1",
    stackName: "shop",
    inputs: { highAvailability: false, domain: "shop.example" },
  });

  await core.post(`${PLATFORM}/${id}/versions`, { revision: 1 });
  await page.goto("/tenant/stacks");
  await page.getByRole("link", { name: "shop", exact: true }).click();
  await expect(page.getByText(/From blueprint web-shop, version 1/)).toBeVisible();
  await expect(page.getByText(/New stacks get version 2/)).toBeVisible();

  await page.getByRole("link", { name: "shop-web" }).click();
  await expect(page.getByText(/does not allow: resize; add and remove disks/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add disk" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Stop" })).toBeEnabled();
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Resize/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /^Resize/ })).toContainText("does not allow this");
  await expect(page.getByRole("button", { name: "Take snapshot" })).toBeEnabled();
});

test("a version waits for a second person, who sees what changes", async ({ page, core }) => {
  const id = await publish(core);
  await page.goto("/system/published-blueprints");
  await page.getByLabel("A second person has to approve every new version").check({ force: true });
  await expect
    .poll(() => core.lastBody("PUT", "/blueprint-settings"))
    .toEqual({
      publishNeedsApproval: true,
    });

  await page.getByRole("link", { name: "web-shop" }).click();
  await page.getByLabel("Definition").fill(DEFINITION.replace("default: 2", "default: 3"));
  await page.getByLabel("Resize", { exact: true }).uncheck({ force: true });
  await saveDraft(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText(/A second person has to approve/)).toBeVisible();
  await page.getByLabel("What is new (optional)").fill("More replicas");
  await page.getByRole("button", { name: "Request approval" }).click();
  await expect(page.getByText("A version waits for approval.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();

  await page.getByRole("link", { name: "Open the request" }).click();
  await expect(page.getByRole("button", { name: "Cancel request" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  const request = page.url().split("/").at(-1);
  await core.post(`/test/approval-requests/${request}/of-someone-else`, {});
  await page.goto("/system/approvals");
  await expect(
    page.getByRole("row", { name: /web-shop.*Platform.*Alex.*More replicas/ })
  ).toBeVisible();
  await page.getByRole("link", { name: "New version of blueprint web-shop" }).click();
  await expect(page.getByText("Changes against version 1")).toBeVisible();
  await expect(page.getByText("+ default: 3")).toBeVisible();
  await expect(page.getByText("- Resize")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("button", { name: "Approve" }).last().click();
  await expect(page.getByText("Published as version 2")).toBeVisible();
});

test("an approval rule names a published blueprint", async ({ page, core }) => {
  const id = await publish(core);
  await page.goto(`/system/tenants/${TENANT}`);
  await page.getByRole("button", { name: "Approvals" }).click();
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Shops");
  await page.getByLabel("web-shop (platform)").check({ force: true });
  await page.getByRole("button", { name: "Add rule" }).last().click();
  await expect(
    page.getByRole("row", { name: /Shops.*Stacks from the blueprint web-shop/ })
  ).toBeVisible();
  expect(await core.lastBody("POST", "/approval-rules")).toMatchObject({ blueprintIds: [id] });

  await page.goto("/tenant/blueprints");
  await page.getByRole("button", { name: "Deploy web-shop" }).click();
  await page.getByLabel("Domain").fill("shop.example");
  await expect(page.getByText("This needs approval")).toBeVisible();
});

test("users without the permission and Core have no pages for authors", async ({ page, core }) => {
  await core.reset({
    license: ACTIVE_LICENSE,
    denied: ["blueprint.publish", "approval.manageRules"],
  });
  await page.goto("/tenant/blueprints");
  await expect(page.getByText("No published blueprints for this tenant yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Published blueprints" })).toHaveCount(0);
  await page.goto("/system/published-blueprints");
  await expect(page.getByText("No published blueprints yet")).toBeVisible();
  await expect(page.getByLabel("A second person has to approve every new version")).toHaveCount(0);

  await core.reset();
  await page.goto("/tenant/blueprints");
  await expect(page.getByRole("link", { name: "Tasks" })).toBeVisible();
  await expect(page.getByText("Published blueprints")).toHaveCount(0);
  await page.goto("/system/dashboard");
  await expect(page.getByRole("link", { name: "Tasks" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Published blueprints" })).toHaveCount(0);
});
