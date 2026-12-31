"use client";

import { Input } from "@/components/ui/atoms/input";
import { Select, type SelectOption } from "@/components/ui/atoms/select";
import type { ReferenceChoice } from "@/lib/api/blueprints";
import type { BlueprintInput, BlueprintInputValue } from "@/types/blueprint";

const isReference = (input: BlueprintInput) =>
  input.type === "subnet" || input.type === "template" || input.type === "profile";

const hasDefault = (input: BlueprintInput) => input.default !== undefined && input.default !== null;

/** What the field shows first. A reference stays empty, because its default can be a name. */
export function initialFieldText(input: BlueprintInput): string {
  return hasDefault(input) && !isReference(input) ? String(input.default) : "";
}

/** The value to send, or undefined to use the default. */
export function toInputValue(input: BlueprintInput, text: string): BlueprintInputValue | undefined {
  if (text === "") return undefined;
  if (input.type === "integer") return Number(text);
  if (input.type === "boolean") return text === "true";
  return text;
}

function selectOptions(input: BlueprintInput, choices: ReferenceChoice[]): SelectOption[] | null {
  if (input.options?.length) {
    return input.options.map((option) => {
      const choice = choices.find(({ id }) => id === option);
      return { value: String(option), label: choice?.label ?? String(option) };
    });
  }
  if (input.type === "boolean") {
    return [
      { value: "true", label: "Yes" },
      { value: "false", label: "No" },
    ];
  }
  if (isReference(input) && choices.length > 0) {
    return choices.map(({ id, label }) => ({ value: id, label }));
  }
  return null;
}

/** The description of an input, and how long its text can be. */
function helperText({ description, minLength, maxLength }: BlueprintInput): string | undefined {
  const length =
    minLength && maxLength
      ? `${minLength} to ${maxLength} characters.`
      : minLength
        ? `At least ${minLength} characters.`
        : maxLength
          ? `At most ${maxLength} characters.`
          : "";
  return [description, length].filter(Boolean).join(" ") || undefined;
}

export interface BlueprintInputFieldProps {
  input: BlueprintInput;
  value: string;
  onChange: (value: string) => void;
  /** What a reference can point to. When empty, the field takes a name or an ID. */
  choices: ReferenceChoice[];
  disabled: boolean;
}

export function BlueprintInputField({
  input,
  value,
  onChange,
  choices,
  disabled,
}: BlueprintInputFieldProps) {
  const title = input.title || input.name;
  const label = input.required ? title : `${title} (optional)`;
  const defaultHint = hasDefault(input) ? `Default: ${input.default}` : undefined;
  const options = selectOptions(input, choices);

  if (options) {
    // Without a blank row, a field that has a default could not go back to it.
    const blank = input.required ? [] : [{ value: "", label: defaultHint ?? "Use the default" }];
    return (
      <Select
        label={label}
        aria-label={title}
        options={[...blank, ...options]}
        placeholder={input.required ? "Select an option" : ""}
        value={value}
        onChange={onChange}
        helperText={input.description}
        disabled={disabled}
        fullWidth
      />
    );
  }
  return (
    <Input
      label={label}
      aria-label={title}
      type={input.secret ? "password" : input.type === "integer" ? "number" : "text"}
      showPasswordToggle={input.secret}
      min={input.minimum ?? undefined}
      max={input.maximum ?? undefined}
      placeholder={defaultHint ?? (isReference(input) ? "Name or ID" : undefined)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      helperText={helperText(input)}
      disabled={disabled}
      fullWidth
    />
  );
}
