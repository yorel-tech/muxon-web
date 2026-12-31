"use client";

import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { toInputValue } from "@/components/blueprint/BlueprintInputField";
import { Button } from "@/components/ui/atoms/button";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import {
  firstValue,
  moveSectionUp,
  placeInput,
  sectionOf,
  setCondition,
  whyAlwaysShown,
} from "@/lib/published-blueprints";
import type { BlueprintInput, BlueprintInputValue } from "@/types/blueprint";
import type { BlueprintForm, FormSection } from "@/types/published-blueprint";

const labelOf = (input: BlueprintInput) => input.title || input.name;

/** The value that another input needs to have. */
function ConditionValue({
  label,
  input,
  value,
  onChange,
}: {
  label: string;
  input: BlueprintInput;
  value: BlueprintInputValue;
  onChange: (value: BlueprintInputValue) => void;
}) {
  const options =
    input.type === "boolean"
      ? [
          { value: "true", label: "Yes" },
          { value: "false", label: "No" },
        ]
      : input.options?.map((option) => ({ value: String(option), label: String(option) }));
  // The API says so when a text is not a number.
  const change = (text: string) => {
    const typed = toInputValue(input, text);
    onChange(typed === undefined || Number.isNaN(typed) ? text : typed);
  };
  return options?.length ? (
    <SelectField label={label} value={String(value)} onChange={change} options={options} />
  ) : (
    <TextField label={label} value={String(value)} onChange={change} />
  );
}

/** Puts the inputs of a definition in sections, and says when they are shown. */
export function FormEditor({
  form,
  inputs,
  onChange,
}: {
  form: BlueprintForm;
  /** Of the saved draft. */
  inputs: BlueprintInput[];
  onChange: (form: BlueprintForm) => void;
}) {
  const changeSection = (index: number, values: Partial<FormSection>) =>
    onChange({
      ...form,
      sections: form.sections.map((section, i) =>
        i === index ? { ...section, ...values } : section
      ),
    });

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {form.sections.map((section, index) => (
          <div key={index} className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <TextField
                label={`Section ${index + 1}`}
                value={section.title}
                onChange={(title) => changeSection(index, { title })}
              />
            </div>
            <div className="min-w-64 flex-[2]">
              <TextField
                label={`Description of section ${index + 1} (optional)`}
                value={section.description ?? ""}
                onChange={(description) => changeSection(index, { description })}
              />
            </div>
            <Button
              variant="ghost"
              aria-label={`Move section ${index + 1} up`}
              title="Move up"
              disabled={index === 0}
              onClick={() => onChange(moveSectionUp(form, index))}
            >
              <ArrowUp size={16} aria-hidden />
            </Button>
            <Button
              variant="ghost"
              aria-label={`Remove section ${index + 1}`}
              title="Remove"
              onClick={() =>
                onChange({ ...form, sections: form.sections.filter((_, i) => i !== index) })
              }
            >
              <Trash2 size={16} aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Plus size={16} />}
          onClick={() =>
            onChange({ ...form, sections: [...form.sections, { title: "", inputs: [] }] })
          }
        >
          Add section
        </Button>
      </div>

      {inputs.length === 0 ? (
        <p className="text-sm text-console-muted">The saved definition has no inputs.</p>
      ) : (
        <ul className="divide-y divide-console-separator">
          {inputs.map((input) => {
            const label = labelOf(input);
            const condition = form.conditions.find((item) => item.input === input.name);
            const other = inputs.find(({ name }) => name === condition?.when);
            const candidates = inputs.filter((item) => item !== input && !item.secret);
            const why = whyAlwaysShown(input);
            return (
              <li key={input.name} className="grid items-start gap-3 py-3 md:grid-cols-4">
                <div className="pt-7 text-sm">
                  <span className="block font-medium text-content">{label}</span>
                  {label !== input.name && (
                    <span className="font-mono text-xs text-console-muted">{input.name}</span>
                  )}
                </div>
                <SelectField
                  label={`Section of ${label}`}
                  value={String(sectionOf(form, input.name))}
                  onChange={(section) => onChange(placeInput(form, input.name, Number(section)))}
                  options={[
                    ...form.sections.map((section, index) => ({
                      value: String(index),
                      label: section.title || `Section ${index + 1}`,
                    })),
                    { value: "-1", label: "None, at the end" },
                  ]}
                />
                <SelectField
                  label={`When ${label} is shown`}
                  value={condition?.when ?? ""}
                  disabled={Boolean(why) && !condition}
                  helperText={why ?? undefined}
                  onChange={(when) => {
                    const next = inputs.find(({ name }) => name === when);
                    onChange(
                      setCondition(
                        form,
                        input.name,
                        next ? { when, equalTo: firstValue(next) } : null
                      )
                    );
                  }}
                  options={[
                    { value: "", label: "Always" },
                    ...candidates.map((item) => ({
                      value: item.name,
                      label: `Depends on ${labelOf(item)}`,
                    })),
                  ]}
                />
                {condition && other && (
                  <ConditionValue
                    label={`${labelOf(other)} is`}
                    input={other}
                    value={condition.equalTo}
                    onChange={(equalTo) =>
                      onChange(setCondition(form, input.name, { when: other.name, equalTo }))
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-sm text-console-muted">
        The inputs come from the saved definition. Save the draft to see new ones here.
      </p>
    </div>
  );
}
