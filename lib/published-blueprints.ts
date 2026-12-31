import { initialFieldText, toInputValue } from "@/components/blueprint/BlueprintInputField";
import { VM_ACTIONS } from "@/lib/vm-actions";
import type { BlueprintInput, BlueprintInputValue } from "@/types/blueprint";
import type { BlueprintContent, BlueprintForm, FormCondition } from "@/types/published-blueprint";

/** The capability of an edition with published blueprints. */
export const PUBLISHED_BLUEPRINTS = "governance.blueprints";

export const EMPTY_FORM: BlueprintForm = { sections: [], conditions: [] };

/** What the user typed, by the name of the input. */
export type InputTexts = Record<string, string>;

export function initialTexts(inputs: BlueprintInput[]): InputTexts {
  return Object.fromEntries(inputs.map((input) => [input.name, initialFieldText(input)]));
}

const conditionOf = (form: BlueprintForm, name: string) =>
  form.conditions.find((condition) => condition.input === name);

/**
 * The inputs that the form shows for these values. One that is hidden has its default, which counts
 * for others that depend on it.
 */
export function visibleInputs(
  inputs: BlueprintInput[],
  form: BlueprintForm,
  texts: InputTexts
): BlueprintInput[] {
  const byName = new Map(inputs.map((input) => [input.name, input]));
  const isVisible = (name: string, depth = 0): boolean => {
    const condition = conditionOf(form, name);
    if (!condition || depth > inputs.length) return true;
    const typed = isVisible(condition.when, depth + 1) ? texts[condition.when] : "";
    const value = typed || String(byName.get(condition.when)?.default ?? "");
    return value === String(condition.equalTo);
  };
  return inputs.filter(({ name }) => isVisible(name));
}

/** The values to send. Hidden and empty inputs use their defaults. */
export function valuesToSend(
  inputs: BlueprintInput[],
  form: BlueprintForm,
  texts: InputTexts,
  { withSecrets }: { withSecrets: boolean }
): Record<string, BlueprintInputValue> {
  const values: Record<string, BlueprintInputValue> = {};
  for (const input of visibleInputs(inputs, form, texts)) {
    const value = toInputValue(input, texts[input.name] ?? "");
    if (value !== undefined && (withSecrets || !input.secret)) values[input.name] = value;
  }
  return values;
}

/** Whether every input that the form shows and that has no default is filled in. */
export function isComplete(
  inputs: BlueprintInput[],
  form: BlueprintForm,
  texts: InputTexts,
  { withSecrets }: { withSecrets: boolean }
): boolean {
  return visibleInputs(inputs, form, texts).every(
    (input) => !input.required || (!withSecrets && input.secret) || Boolean(texts[input.name])
  );
}

export interface FieldGroup {
  /** Null for inputs that are in no section. */
  title: string | null;
  description?: string | null;
  inputs: BlueprintInput[];
}

/** The inputs in the order of the form, without sections that have nothing to show. */
export function groupInputs(shown: BlueprintInput[], form: BlueprintForm): FieldGroup[] {
  const placed = new Set(form.sections.flatMap((section) => section.inputs));
  return [
    ...form.sections.map(({ title, description, inputs }) => ({
      title,
      description,
      inputs: inputs.flatMap((name) => shown.filter((input) => input.name === name)),
    })),
    { title: null, inputs: shown.filter(({ name }) => !placed.has(name)) },
  ].filter((group) => group.inputs.length > 0);
}

// Changes to the form in the editor

export function sectionOf(form: BlueprintForm, input: string): number {
  return form.sections.findIndex((section) => section.inputs.includes(input));
}

/** Moves an input to a section, or out of all with -1. */
export function placeInput(form: BlueprintForm, input: string, section: number): BlueprintForm {
  return {
    ...form,
    sections: form.sections.map((item, index) => {
      const others = item.inputs.filter((name) => name !== input);
      return { ...item, inputs: index === section ? [...others, input] : others };
    }),
  };
}

export function moveSectionUp(form: BlueprintForm, index: number): BlueprintForm {
  const sections = [...form.sections];
  sections.splice(index - 1, 0, ...sections.splice(index, 1));
  return { ...form, sections };
}

/** Sets when an input is shown, or shows it always with null. */
export function setCondition(
  form: BlueprintForm,
  input: string,
  condition: Omit<FormCondition, "input"> | null
): BlueprintForm {
  const others = form.conditions.filter((item) => item.input !== input);
  return { ...form, conditions: condition ? [...others, { input, ...condition }] : others };
}

/** A value that the input can have, to begin a condition with. */
export function firstValue(input: BlueprintInput): BlueprintInputValue {
  if (input.type === "boolean") return true;
  if (input.options?.length) return input.options[0];
  return input.default ?? (input.type === "integer" ? 0 : "");
}

/** Why the form cannot hide an input, or null if it can. */
export function whyAlwaysShown(input: BlueprintInput): string | null {
  return input.required ? "Give it a default to hide it at times." : null;
}

// Comparison of a draft with a version

/** The form and the allowed actions as lines of text, so that people can compare them. */
export function describeForm(form: BlueprintForm): string {
  return [
    ...form.sections.flatMap(({ title, description, inputs }) => [
      `Section ${title}: ${inputs.join(", ") || "no inputs"}`,
      ...(description ? [`  ${description}`] : []),
    ]),
    ...form.conditions
      .map(({ input, when, equalTo }) => `${input} is shown while ${when} is ${equalTo}`)
      .sort(),
  ].join("\n");
}

export function describeActions(content: Pick<BlueprintContent, "allowedActions">): string {
  return VM_ACTIONS.filter(({ value }) => content.allowedActions.includes(value))
    .map(({ label }) => label)
    .join("\n");
}

export interface DiffLine {
  kind: "same" | "added" | "removed" | "gap";
  text: string;
}

const CONTEXT = 3;
/** Texts with more pairs of lines are shown as removed and added as a whole. */
const MOST_PAIRS = 4_000_000;

/** What changed between two texts, line by line, with a few equal lines around each change. */
export function diffLines(before: string, after: string): DiffLine[] {
  const split = (text: string) => (text ? text.replace(/\n$/, "").split("\n") : []);
  const [a, b] = [split(before), split(after)];
  if (before === after) return [];
  if (a.length * b.length > MOST_PAIRS) {
    return [
      ...a.map((text) => ({ kind: "removed" as const, text })),
      ...b.map((text) => ({ kind: "added" as const, text })),
    ];
  }
  // The length of the longest common part of what follows each pair of lines.
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] =
        a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: "same", text: a[i++] });
      j++;
    } else if (i < a.length && (j === b.length || common[i + 1][j] >= common[i][j + 1])) {
      lines.push({ kind: "removed", text: a[i++] });
    } else {
      lines.push({ kind: "added", text: b[j++] });
    }
  }
  const isNear = (index: number) =>
    lines
      .slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1)
      .some((line) => line.kind !== "same");
  const shown: DiffLine[] = [];
  lines.forEach((line, index) => {
    if (isNear(index)) shown.push(line);
    else if (shown.at(-1)?.kind !== "gap") shown.push({ kind: "gap", text: "…" });
  });
  return lines.every((line) => line.kind === "same") ? [] : shown;
}
