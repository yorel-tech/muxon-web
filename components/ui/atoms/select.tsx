"use client";

import { forwardRef, useState, type ReactNode, type ChangeEvent, type FocusEvent } from "react";
import { ChevronDown, Check } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label?: string;
  error?: string;
  helperText?: string;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onFocus?: (event: FocusEvent<HTMLSelectElement>) => void;
  onBlur?: (event: FocusEvent<HTMLSelectElement>) => void;
  disabled?: boolean;
  placeholder?: string;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  name?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  className?: string;
}

const sizeStyles: Record<string, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-3 text-sm",
  lg: "h-10 px-3.5 text-base",
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      error,
      helperText,
      options,
      value,
      defaultValue,
      onChange,
      onFocus,
      onBlur,
      disabled = false,
      placeholder = "Select an option",
      fullWidth = false,
      size = "md",
      name,
      id,
      "aria-label": ariaLabel,
      "aria-invalid": ariaInvalid,
      className = "",
    }: SelectProps,
    ref
  ) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
      <div className={`${fullWidth ? "w-full" : ""}`}>
        {label && (
          <label className="block text-sm font-medium text-content-secondary mb-1.5">{label}</label>
        )}
        <div className="relative">
          <select
            ref={ref}
            disabled={disabled}
            value={value}
            defaultValue={defaultValue}
            onChange={(e) => onChange?.(e.target.value)}
            onFocus={onFocus}
            onBlur={(e) => {
              setIsOpen(false);
              onBlur?.(e);
            }}
            onClick={() => setIsOpen(!isOpen)}
            name={name}
            id={id}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid || !!error}
            className={`
            console-control w-full appearance-none rounded-lg transition-shadow duration-150
            ${sizeStyles[size]}
            ${disabled ? "opacity-50 cursor-not-allowed" : ""}
            pr-10
            ${className}
          `}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className={`absolute right-3 top-1/2 -translate-y-1/2 text-console-muted pointer-events-none transition-transform ${isOpen ? "rotate-180" : ""}`}
            size={size === "lg" ? 20 : 16}
          />
        </div>
        {helperText && (
          <p className={`mt-1.5 text-sm ${error ? "text-error-600" : "text-console-muted"}`}>
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

Select.displayName = "Select";
