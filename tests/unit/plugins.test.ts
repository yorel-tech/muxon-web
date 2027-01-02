import { afterEach, describe, expect, it, vi } from "vitest";
import { findNavLocation, getNavigation } from "@/components/ui/organisms/navigation";
import { alertLink, alertTitle, type PlatformAlert } from "@/lib/alerts";
import { modulePath, pageContext, pluginApiBase, type UiModule } from "@/lib/plugin-modules";
import {
  capabilityTypes,
  describeCapability,
  listed,
  parseManifest,
  type Plugin,
  type PluginCapability,
} from "@/lib/plugins";

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiRequest, apiGet: vi.fn() }));

const page = (changes: Partial<UiModule> = {}): UiModule => ({
  plugin: "spend",
  pluginName: "Spend",
  id: "costs",
  displayName: "Costs",
  moduleUrl: "/api/v1/ui/modules/abc.js",
  place: "tenant-navigation",
  group: "Settings",
  targetKinds: [],
  permissions: ["spend:read"],
  ...changes,
});

describe("pages of plugins in the navigation", () => {
  const labels = (role: "system" | "tenant", group: string, modules: UiModule[]) =>
    getNavigation(role, false, modules)
      .find(({ label }) => label === group)
      ?.items.map((item) => item.label);

  it("come last in the group that they name, in their portal", () => {
    expect(labels("tenant", "Settings", [page()])).toEqual(["Administration", "Costs"]);
    expect(labels("system", "Platform", [page({ group: "Platform" })])).not.toContain("Costs");
    const tab = page({ place: "tenant-tab", group: null });
    expect(JSON.stringify(getNavigation("system", false, [tab]))).not.toContain("spend");
  });

  it("add the group when this edition or user has no other page in it", () => {
    const modules = [page({ place: "system-navigation", group: "Extra" })];
    expect(labels("system", "Extra", modules)).toEqual(["Costs"]);
    expect(labels("system", "Extra", [])).toBeUndefined();
  });

  it("are not taken for the Plugins page", () => {
    const modules = [page({ place: "system-navigation", group: "Platform" })];
    const path = modulePath("system", modules[0]);
    expect(path).toBe("/system/plugins/spend/costs");
    expect(findNavLocation("system", path, false, modules)?.item.label).toBe("Costs");
    expect(findNavLocation("system", path, false)).toBeNull();
    expect(findNavLocation("system", "/system/plugins", false)?.item.label).toBe("Plugins");
    expect(findNavLocation("system", "/system/tenants/1", false)?.item.label).toBe("Tenants");
  });
});

describe("the context of a page", () => {
  const host = { tenant: { id: "t-1", name: "Example" }, navigate: vi.fn(), notify: vi.fn() };
  afterEach(() => {
    vi.unstubAllGlobals();
    apiRequest.mockReset();
  });
  const contextOf = (module: UiModule) => {
    const classes = new Set<string>();
    vi.stubGlobal("document", {
      documentElement: { lang: "en", classList: { contains: (name: string) => classes.has(name) } },
    });
    return { context: pageContext(module, host), classes };
  };

  it("calls the API of its plugin in the scope of the page", async () => {
    apiRequest.mockResolvedValue({ items: [] });
    await contextOf(page()).context.api("/reports", { query: { month: "2027-01", all: null } });
    expect(apiRequest).toHaveBeenLastCalledWith(
      "/api/v1/tenants/t-1/plugins/spend/reports?month=2027-01",
      { method: "GET", body: undefined, asFile: false }
    );
    await contextOf(page({ place: "tenant-tab" })).context.api("/limits", {
      method: "PUT",
      body: { amount: 0 },
    });
    expect(apiRequest).toHaveBeenLastCalledWith("/api/v1/plugins/spend/limits", {
      method: "PUT",
      body: '{"amount":0}',
      asFile: false,
    });
    expect(pluginApiBase("spend", "system-navigation")).toBe("/api/v1/plugins/spend");
  });

  it("gives pages a message that they can show", async () => {
    const refused = new Error("API request failed: 409 Conflict - The month is closed");
    apiRequest.mockRejectedValue(Object.assign(refused, { status: 409, code: "CONFLICT" }));
    await expect(contextOf(page()).context.api("/close")).rejects.toMatchObject({
      message: "The month is closed",
      status: 409,
      code: "CONFLICT",
    });
  });

  it("follows the theme", () => {
    const { context, classes } = contextOf(page());
    expect(context.theme).toBe("light");
    classes.add("dark");
    expect(context.theme).toBe("dark");
    expect(context.permissions).toEqual(["spend:read"]);
  });
});

describe("manifests", () => {
  it("can be YAML or JSON", () => {
    const expected = { metadata: { name: "spend" } };
    expect(parseManifest("metadata:\n  name: spend\n")).toEqual(expected);
    expect(parseManifest(JSON.stringify(expected))).toEqual(expected);
  });

  it.each(["a: [", "just text", "- a\n- b", ""])("refuses %j", (text) => {
    expect(() => parseManifest(text)).toThrow(/This is not/);
  });
});

describe("capabilities in words", () => {
  const capability = (changes: Partial<PluginCapability>): PluginCapability => ({
    type: "api",
    optional: false,
    accepted: false,
    supported: true,
    kinds: [],
    ...changes,
  });
  const plugin = { routes: [{}, {}], modules: [{ displayName: "Costs" }] } as unknown as Plugin;
  const text = (changes: Partial<PluginCapability>) =>
    describeCapability(capability(changes), plugin).text;

  it("say what the plugin gets", () => {
    expect(
      text({ type: "request-check", kinds: ["VM_CREATE", "VM_RESIZE", "NEW_KIND"] })
    ).toContain("about new VMs, larger VMs and NEW_KIND first");
    expect(text({ type: "api" })).toContain("2 addresses");
    expect(text({ type: "ui-extension" })).toMatch(/^Costs\. .*rights of the user/);
    expect(describeCapability(capability({ type: "later" }), plugin).title).toBe("later");
    expect(listed(["a"])).toBe("a");
  });

  it("are one choice for each type", () => {
    const types = capabilityTypes({
      capabilities: [
        capability({ type: "runtime", name: "a", optional: true }),
        capability({ type: "runtime", name: "b" }),
        capability({ type: "email-sender", optional: true }),
      ],
    } as Plugin);
    expect(types.map(({ type, name, optional }) => [type, name, optional])).toEqual([
      ["runtime", "a, b", false],
      ["email-sender", undefined, true],
    ]);
  });
});

it("links alerts about plugins to the Plugins page", () => {
  const alert = { rule: "PLUGIN_DOWN", resourceType: "PLUGIN", resourceName: "Spend" };
  expect(alertTitle(alert as PlatformAlert)).toBe("Plugin is not answering: Spend");
  expect(alertLink(alert as PlatformAlert)).toBe("/system/plugins");
});
