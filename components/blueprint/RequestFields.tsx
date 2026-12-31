"use client";

import { BlueprintInputField } from "@/components/blueprint/BlueprintInputField";
import type { ReferenceChoice } from "@/lib/api/blueprints";
import { groupInputs, visibleInputs, type InputTexts } from "@/lib/published-blueprints";
import type { BlueprintInput, BlueprintInputType } from "@/types/blueprint";
import type { BlueprintForm } from "@/types/published-blueprint";

export type Choices = Partial<Record<BlueprintInputType, ReferenceChoice[]>>;

/** The inputs of a blueprint in the sections of its form, without those that are hidden now. */
export function RequestFields({
  inputs,
  form,
  values,
  onChange,
  choices = {},
  disabled = false,
}: {
  inputs: BlueprintInput[];
  form: BlueprintForm;
  values: InputTexts;
  onChange: (name: string, value: string) => void;
  choices?: Choices;
  disabled?: boolean;
}) {
  const groups = groupInputs(visibleInputs(inputs, form, values), form);
  return (
    <>
      {groups.map((group, index) => {
        const fields = group.inputs.map((input) => (
          <BlueprintInputField
            key={input.name}
            input={input}
            value={values[input.name] ?? ""}
            onChange={(value) => onChange(input.name, value)}
            choices={choices[input.type] ?? []}
            disabled={disabled}
          />
        ));
        if (group.title === null) {
          return (
            <div key="rest" className="space-y-4">
              {fields}
            </div>
          );
        }
        return (
          <section
            key={index}
            aria-label={group.title}
            className="space-y-4 border-t border-console-separator pt-4"
          >
            <h3 className="text-sm font-semibold text-content">{group.title}</h3>
            {group.description && <p className="text-sm text-console-muted">{group.description}</p>}
            {fields}
          </section>
        );
      })}
    </>
  );
}
