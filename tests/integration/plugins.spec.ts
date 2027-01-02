import { expect, rowAction, TENANT, test, type Core } from "./console";

const manifest = (changes: { version?: string; address?: string } = {}) => ({
  metadata: { name: "notes", version: changes.version ?? "1.0.0", displayName: "Notes" },
  spec: {
    grpc: { address: changes.address ?? "plugin-notes:9100" },
    permissions: [
      {
        action: "notes:read",
        scope: "TENANT",
        description: "View notes",
        roles: ["workload:user"],
      },
    ],
    capabilities: [
      { type: "directory-reader" },
      { type: "request-check", optional: true, config: { kinds: ["VM_CREATE", "VM_START"] } },
      {
        type: "ui-extension",
        config: {
          modules: [
            { id: "notes", displayName: "Notes", place: "tenant-navigation", group: "Compute" },
            {
              id: "overview",
              displayName: "All notes",
              place: "system-navigation",
              group: "Costs",
            },
            { id: "broken", displayName: "Broken", place: "system-navigation", group: "Platform" },
            { id: "tab", displayName: "Notes", place: "tenant-tab" },
          ],
        },
      },
    ],
  },
});

async function activePlugin(core: Core) {
  const { plugin } = (await core.post("/api/v1/admin/plugins", {
    manifest: manifest(),
  })) as unknown as { plugin: { id: string } };
  await core.post(`/api/v1/admin/plugins/${plugin.id}/activate`, {
    acceptedCapabilities: ["directory-reader", "ui-extension"],
  });
  return plugin.id;
}

test("registers and activates a plugin with a choice", async ({ page, core }) => {
  await page.goto("/system/plugins");
  await page.getByRole("button", { name: "Register plugin" }).click();
  const text = page.getByRole("textbox", { name: "Manifest" });
  await text.fill("a: [");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByText("This is not valid YAML or JSON.")).toBeVisible();
  await text.fill("metadata: {}");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByText("metadata.name is missing")).toBeVisible();
  await text.fill(JSON.stringify(manifest()));
  await page.getByRole("button", { name: "Register", exact: true }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download tls.key" }).click();
  expect((await download).suggestedFilename()).toBe("tls.key");
  await page.getByRole("button", { name: "I have saved the files" }).click();
  await expect(page.getByText("Not active yet")).toBeVisible();

  await rowAction(page, "Notes 1.0.0", "Activate");
  await expect(page.getByText("names of all tenants")).toBeVisible();
  await expect(page.getByText("with the rights of the user who opens them")).toBeVisible();
  const check = page.getByRole("checkbox", { name: /Decide about requests/ });
  await expect(check).not.toBeChecked();
  await expect(check).toHaveAccessibleName(/new VMs and starts of VMs.*depend on this plugin/);
  await expect(page.getByText("When the plugin does not answer")).toHaveCount(0);
  await check.check();
  await page.getByRole("radio", { name: /Refuse requests/ }).check();
  await page.getByRole("button", { name: "Activate", exact: true }).last().click();

  await expect(page.getByText("Active", { exact: true })).toBeVisible();
  expect(await core.lastBody("POST", "/activate")).toEqual({
    acceptedCapabilities: ["directory-reader", "ui-extension", "request-check"],
    whenUnavailable: "REFUSE",
  });
  // Without a reload.
  await expect(page.getByRole("link", { name: "All notes" })).toBeVisible();

  await rowAction(page, "Notes 1.0.0", "Change");
  await expect(check).toBeChecked();
  await check.uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(check).toHaveCount(0);
  expect(await core.lastBody("PATCH", "")).toEqual({
    acceptedCapabilities: ["directory-reader", "ui-extension"],
  });
});

test("shows why a plugin could not be activated", async ({ page, core }) => {
  await core.post("/api/v1/admin/plugins", { manifest: manifest({ address: "down:9100" }) });
  await page.goto("/system/plugins");
  await rowAction(page, "Notes 1.0.0", "Activate");
  await page.getByRole("button", { name: "Activate", exact: true }).last().click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Cannot reach");
  await page.getByRole("button", { name: "Cancel" }).click();
  const row = page.getByRole("row", { name: /Notes/ });
  await expect(row).toContainText("Not active yet");
  await expect(row).toContainText("Cannot reach the plugin at down:9100");
});

test("a disabled plugin loses its pages and can be removed", async ({ page, core }) => {
  await activePlugin(core);
  await page.goto("/system/plugins");
  await rowAction(page, "Notes 1.0.0", "Disable");
  await page.getByRole("button", { name: "Disable", exact: true }).last().click();
  await expect(page.getByText("Disabled", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "All notes" })).toHaveCount(0);

  await page.goto("/system/plugins/notes/overview");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await page.goto("/system/plugins");
  await rowAction(page, "Notes 1.0.0", "Remove");
  await page.getByRole("button", { name: "Remove", exact: true }).last().click();
  await expect(page.getByText("No plugins")).toBeVisible();
});

test("who may only see plugins cannot change them", async ({ page, core }) => {
  await core.reset({ denied: ["plugin.manage"] });
  await activePlugin(core);
  await page.goto("/system/plugins");
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByText("as a tab on the page of a tenant")).toBeVisible();
  await expect(page.getByText("(not allowed)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Register plugin" })).toHaveCount(0);
  await expect(page.getByTitle("Actions for Notes 1.0.0")).toHaveCount(0);

  await core.reset({ denied: ["plugin.view", "plugin.manage"] });
  await page.goto("/system/servers");
  await expect(page.getByRole("link", { name: "Servers", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plugins", exact: true })).toHaveCount(0);
});

test("a page works with its own API in the open tenant", async ({ page, core }) => {
  await activePlugin(core);
  await page.goto("/tenant/vms");
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await expect(page).toHaveURL(/\/tenant\/plugins\/notes\/notes$/);
  await expect(page.getByRole("heading", { name: "Notes of Example" })).toBeVisible();
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "First" })).toBeVisible();
  await expect(page.getByText("The note was added")).toBeVisible();
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("There is a note already")).toBeVisible();
  await page.getByRole("button", { name: "Show VMs" }).click();
  await expect(page).toHaveURL(/\/tenant\/vms$/);
  expect(await page.evaluate(() => (window as { notesEnded?: boolean }).notesEnded)).toBe(true);
});

test("a page leaves out what the user may not do, and goes with the tenant", async ({
  page,
  core,
}) => {
  await core.reset({ readOnly: true });
  await activePlugin(core);
  await page.addInitScript((tenant) => {
    const list = [
      { id: tenant, name: "Example" },
      { id: "tenant-2", name: "Other" },
    ];
    localStorage.setItem("tenantList", JSON.stringify(list));
  }, TENANT);
  await page.goto("/tenant/plugins/notes/notes");
  await expect(page.getByRole("heading", { name: "Notes of Example" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add note" })).toHaveCount(0);

  await page.getByLabel("Active tenant").selectOption("tenant-2");
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.getByRole("link", { name: "VMs", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Notes", exact: true })).toHaveCount(0);
});

test("a page that fails says so, and the console works on", async ({ page, core }) => {
  await activePlugin(core);
  await page.goto("/system/plugins/notes/broken");
  await expect(page.getByRole("alert").filter({ hasText: "Broken" })).toContainText(
    "The plugin forgot something"
  );
  await page.getByRole("link", { name: "All notes" }).click();
  const heading = page.getByRole("heading", { name: "Overview, light" });
  await expect(heading).toHaveCSS("color", "rgb(1, 2, 3)");

  // Its styles do not reach the console.
  await page.getByRole("link", { name: "Plugins", exact: true }).click();
  const own = page.getByRole("heading", { name: "Plugins", exact: true });
  await expect(own).not.toHaveCSS("color", "rgb(1, 2, 3)");
});

test("a user does not see a page without the permission for it", async ({ page, core }) => {
  await core.reset({ denied: ["notes.overview"] });
  await activePlugin(core);
  await page.goto("/system/plugins/notes/overview");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Broken" })).toBeVisible();
  await expect(page.getByRole("link", { name: "All notes" })).toHaveCount(0);
});

test("the page of a tenant has the tab of a plugin", async ({ page, core }) => {
  await activePlugin(core);
  await page.goto(`/system/tenants/${TENANT}`);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByText("has 0 notes")).toBeVisible();
});
