"use client";

import { forwardRef, useState, type ReactNode, type ChangeEvent, type FocusEvent } from "react";
import { AlertCircle } from "lucide-react";

export interface TextareaProps {
  label?: string;
  error?: string;
  helperText?: string;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  onFocus?: (event: FocusEvent<HTMLTextAreaElement>) => void;
  onBlur?: (event: FocusEvent<HTMLTextAreaElement>) => void;
  rows?: number;
  maxLength?: number;
  name?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  className?: string;
}

const sizeStyles: Record<string, string> = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-3 py-2 text-sm",
  lg: "px-3.5 py-2.5 text-base",
};

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      error,
      helperText,
      fullWidth = false,
      size = "md",
      disabled = false,
      placeholder,
      value,
      defaultValue,
      onChange,
      onFocus,
      onBlur,
      rows = 4,
      maxLength,
      name,
      id,
      "aria-label": ariaLabel,
      "aria-invalid": ariaInvalid,
      className = "",
    }: TextareaProps,
    ref
  ) => {
    const [characterCount, setCharacterCount] = useState(0);

    const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
      const newValue = event.target.value;
      setCharacterCount(newValue.length);
      onChange?.(event);
    };

    return (
      <div className={`${fullWidth ? "w-full" : ""}`}>
        {label && (
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-sm font-medium text-content-secondary">{label}</label>
            {maxLength && (
              <span
                className={`text-sm ${characterCount > maxLength ? "text-error-600" : "text-console-muted"}`}
              >
                {characterCount} / {maxLength}
              </span>
            )}
          </div>
        )}
        <div className="relative">
          <textarea
            ref={ref}
            disabled={disabled}
            placeholder={placeholder}
            value={value}
            defaultValue={defaultValue}
            onChange={handleChange}
            onFocus={onFocus}
            onBlur={onBlur}
            rows={rows}
            maxLength={maxLength}
            name={name}
            id={id}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid || !!error}
            className={`
            console-control w-full rounded-lg transition-shadow duration-150
            ${sizeStyles[size]}
            ${disabled ? "opacity-50 cursor-not-allowed" : ""}
            resize-none
            ${className}
          `}
          />
          {error && <AlertCircle className="absolute right-3 top-3 text-error-600" size={18} />}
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

Textarea.displayName = "Textarea";
