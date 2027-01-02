"use client";

import { Input, type InputProps } from "@/components/ui/atoms/input";
import { Select, type SelectOption } from "@/components/ui/atoms/select";

type TextFieldProps = Pick<
  InputProps,
  "placeholder" | "helperText" | "disabled" | "type" | "min"
> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** Full-width text input whose label screen readers also announce. */
export function TextField({ label, onChange, ...props }: TextFieldProps) {
  return (
    <Input
      {...props}
      label={label}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
      fullWidth
    />
  );
}

export interface SelectFieldProps<T extends string> {
  label: string;
  value: T | "";
  onChange: (value: T) => void;
  options: (SelectOption & { value: T })[];
  placeholder?: string;
  helperText?: string;
  disabled?: boolean;
}

/** Full-width select whose label screen readers also announce. */
export function SelectField<T extends string>({
  label,
  onChange,
  // Without one, the select would add an entry of its own.
  placeholder = "",
  ...props
}: SelectFieldProps<T>) {
  return (
    <Select
      {...props}
      placeholder={placeholder}
      label={label}
      aria-label={label}
      onChange={(value) => onChange(value as T)}
      fullWidth
    />
  );
}
