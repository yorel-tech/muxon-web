import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import {
  authoring,
  deployPublishedBlueprint,
  fetchStackBlueprint,
} from "@/lib/api/published-blueprints";
import {
  describeActions,
  describeForm,
  diffLines,
  EMPTY_FORM,
  firstValue,
  groupInputs,
  initialTexts,
  isComplete,
  moveSectionUp,
  placeInput,
  sectionOf,
  setCondition,
  valuesToSend,
  visibleInputs,
} from "@/lib/published-blueprints";
import { blueprintEstimate } from "@/lib/showback";
import type { BlueprintInput } from "@/types/blueprint";
import type { BlueprintForm } from "@/types/published-blueprint";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}));

beforeEach(() => vi.clearAllMocks());

const input = (values: Partial<BlueprintInput> & { name: string }): BlueprintInput => ({
  type: "string",
  required: values.default === undefined,
  secret: false,
  ...values,
});
const INPUTS = [
  input({ name: "highAvailability", type: "boolean", default: false }),
  input({ name: "replicas", type: "integer", default: 2 }),
  input({ name: "witness", default: "none" }),
  input({ name: "domain" }),
  input({ name: "password", secret: true }),
];
const FORM: BlueprintForm = {
  sections: [
    { title: "Name", inputs: ["password", "domain"] },
    { title: "Failover", inputs: ["replicas"] },
  ],
  conditions: [
    { input: "replicas", when: "highAvailability", equalTo: true },
    { input: "witness", when: "replicas", equalTo: 3 },
  ],
};
const names = (inputs: BlueprintInput[]) => inputs.map(({ name }) => name);

describe("the request form", () => {
  it("shows an input only while the other one has the value", () => {
    const texts = initialTexts(INPUTS);
    expect(names(visibleInputs(INPUTS, FORM, texts))).toEqual([
      "highAvailability",
      "domain",
      "password",
    ]);
    const on = { ...texts, highAvailability: "true", replicas: "3" };
    expect(names(visibleInputs(INPUTS, FORM, on))).toContain("replicas");
    expect(names(visibleInputs(INPUTS, FORM, on))).toContain("witness");
  });

  it("counts the default of a hidden input, not what was typed into it before", () => {
    const texts = { ...initialTexts(INPUTS), highAvailability: "false", replicas: "3" };
    expect(names(visibleInputs(INPUTS, FORM, texts))).not.toContain("witness");
  });

  it("counts the default of an input that was emptied", () => {
    const form = {
      ...EMPTY_FORM,
      conditions: [{ input: "witness", when: "replicas", equalTo: 2 }],
    };
    expect(names(visibleInputs(INPUTS, form, { replicas: "" }))).toContain("witness");
  });

  it("does not hang on conditions that go in a circle", () => {
    const form = {
      ...EMPTY_FORM,
      conditions: [
        { input: "replicas", when: "witness", equalTo: "none" },
        { input: "witness", when: "replicas", equalTo: 2 },
      ],
    };
    expect(visibleInputs(INPUTS, form, {}).length).toBeGreaterThan(0);
  });

  it("sends typed values without hidden ones, and secrets only when asked to", () => {
    const texts = {
      highAvailability: "false",
      replicas: "5",
      witness: "x",
      domain: "shop.example",
      password: "hunter2",
    };
    expect(valuesToSend(INPUTS, FORM, texts, { withSecrets: false })).toEqual({
      highAvailability: false,
      domain: "shop.example",
    });
    expect(
      valuesToSend(INPUTS, FORM, { ...texts, highAvailability: "true" }, { withSecrets: true })
    ).toEqual({
      highAvailability: true,
      replicas: 5,
      domain: "shop.example",
      password: "hunter2",
    });
  });

  it("is complete when every shown input without a default is filled in", () => {
    const texts = { ...initialTexts(INPUTS), domain: "shop.example" };
    expect(isComplete(INPUTS, FORM, texts, { withSecrets: true })).toBe(false);
    expect(isComplete(INPUTS, FORM, texts, { withSecrets: false })).toBe(true);
    expect(isComplete(INPUTS, FORM, { ...texts, password: "x" }, { withSecrets: true })).toBe(true);
  });

  it("keeps the order of the sections, leaves out empty ones, and puts the rest at the end", () => {
    const shown = visibleInputs(INPUTS, FORM, initialTexts(INPUTS));
    expect(groupInputs(shown, FORM).map((group) => [group.title, names(group.inputs)])).toEqual([
      ["Name", ["password", "domain"]],
      [null, ["highAvailability"]],
    ]);
  });
});

describe("the form editor", () => {
  it("has an input in one section at most", () => {
    const moved = placeInput(FORM, "domain", 1);
    expect(moved.sections.map(({ inputs }) => inputs)).toEqual([
      ["password"],
      ["replicas", "domain"],
    ]);
    expect(sectionOf(moved, "domain")).toBe(1);
    expect(sectionOf(placeInput(moved, "domain", -1), "domain")).toBe(-1);
  });

  it("moves a section up", () => {
    expect(moveSectionUp(FORM, 1).sections.map(({ title }) => title)).toEqual(["Failover", "Name"]);
  });

  it("has one condition for each input", () => {
    const changed = setCondition(FORM, "replicas", { when: "domain", equalTo: "x" });
    expect(changed.conditions).toHaveLength(2);
    expect(setCondition(changed, "replicas", null).conditions).toEqual([FORM.conditions[1]]);
  });

  it("starts a condition with a value that the input can have", () => {
    expect(INPUTS.slice(0, 4).map(firstValue)).toEqual([true, 2, "none", ""]);
    expect(firstValue(input({ name: "size", options: ["small", "large"] }))).toBe("small");
    expect(firstValue(input({ name: "count", type: "integer" }))).toBe(0);
  });
});

describe("the comparison", () => {
  it("shows changed lines with a few lines around them", () => {
    const before = ["a", "b", "c", "d", "e", "f", "g"].join("\n");
    const lines = diffLines(before, before.replace("f", "F") + "\nh");
    expect(lines.map(({ kind, text }) => `${kind} ${text}`)).toEqual([
      "gap …",
      "same c",
      "same d",
      "same e",
      "removed f",
      "added F",
      "same g",
      "added h",
    ]);
  });

  it("is empty for equal texts, and has every line of a new one", () => {
    expect(diffLines("a\nb\n", "a\nb\n")).toEqual([]);
    expect(diffLines("", "a\nb").map(({ kind }) => kind)).toEqual(["added", "added"]);
  });

  it("does not compare very long texts line by line", () => {
    const long = "x\n".repeat(3000);
    expect(diffLines(long, `${long}y`)).toHaveLength(6001);
  });

  it("puts the form and the allowed actions in words", () => {
    expect(describeForm(FORM)).toBe(
      [
        "Section Name: password, domain",
        "Section Failover: replicas",
        "replicas is shown while highAvailability is true",
        "witness is shown while replicas is 3",
      ].join("\n")
    );
    expect(describeActions({ allowedActions: ["DELETE", "RESIZE"] })).toBe("Resize\nDelete the VM");
  });
});

describe("the API", () => {
  it("has a path for the platform and one for each tenant", async () => {
    await authoring(null).list();
    expect(apiGet).toHaveBeenLastCalledWith("/api/v1/published-blueprints");
    await authoring("t").retire("b", 2);
    expect(apiPost).toHaveBeenLastCalledWith(
      "/api/v1/tenants/t/managed-blueprints/b/versions/2/retire"
    );
  });

  it("estimates and deploys published blueprints at their own path", async () => {
    const body = { version: 2, tenantDatacenterGrantId: "g", stackName: "s", inputs: {} };
    await deployPublishedBlueprint("t", "b", body);
    expect(apiPost).toHaveBeenLastCalledWith(
      "/api/v1/tenants/t/published-blueprints/b/deploy",
      body
    );
    expect(blueprintEstimate("t", "b", body).path).toBe(
      "/api/v1/tenants/t/published-blueprints/b/cost-estimates"
    );
    expect(blueprintEstimate("t", "b", { ...body, version: undefined }).path).toBe(
      "/api/v1/tenants/t/blueprints/b/cost-estimates"
    );
  });

  it("knows that most stacks are not from a published blueprint", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(404, "Not found"));
    await expect(fetchStackBlueprint("t", "s")).resolves.toBeNull();
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(500, "Broken"));
    await expect(fetchStackBlueprint("t", "s")).rejects.toThrow("Broken");
  });
});
