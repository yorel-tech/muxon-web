"use client";

import { forwardRef, useState, type ReactNode, type ChangeEvent, type FocusEvent } from "react";
import { AlertCircle, Eye, EyeOff, Search } from "lucide-react";

export interface InputProps {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "default" | "search";
  showPasswordToggle?: boolean;
  disabled?: boolean;
  placeholder?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onFocus?: (event: FocusEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  type?: "text" | "password" | "email" | "search" | "number" | "color" | "date";
  min?: number;
  max?: number;
  step?: number | string;
  name?: string;
  id?: string;
  required?: boolean;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  className?: string;
}

const sizeStyles: Record<string, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-3 text-sm",
  lg: "h-10 px-3.5 text-base",
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      helperText,
      leftIcon,
      rightIcon,
      fullWidth = false,
      size = "md",
      variant = "default",
      showPasswordToggle = false,
      disabled = false,
      placeholder,
      value,
      defaultValue,
      onChange,
      onFocus,
      onBlur,
      type = "text",
      min,
      max,
      step,
      name,
      id,
      required,
      "aria-label": ariaLabel,
      "aria-invalid": ariaInvalid,
      className = "",
    }: InputProps,
    ref
  ) => {
    const [showPassword, setShowPassword] = useState(false);

    return (
      <div className={`${fullWidth ? "w-full" : ""}`}>
        {label && (
          <label htmlFor={id} className="block text-sm font-medium text-content-secondary mb-1.5">
            {label}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-console-muted">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            type={
              showPasswordToggle && type === "password"
                ? showPassword
                  ? "text"
                  : "password"
                : type
            }
            disabled={disabled}
            placeholder={placeholder}
            value={value !== undefined ? String(value) : undefined}
            defaultValue={defaultValue !== undefined ? String(defaultValue) : undefined}
            onChange={onChange}
            onFocus={onFocus}
            onBlur={onBlur}
            min={min}
            max={max}
            step={step}
            name={name}
            id={id}
            required={required}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid || !!error}
            className={`
              console-control w-full rounded-lg transition-shadow duration-150
              ${sizeStyles[size]}
              ${leftIcon ? "pl-9" : ""}
              ${rightIcon || error || variant === "search" || showPasswordToggle ? "pr-10" : ""}
              ${disabled ? "opacity-50 cursor-not-allowed" : ""}
              ${className}
            `}
          />
          {showPasswordToggle && type === "password" && (
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-console-muted hover:text-gray-600 focus:outline-none"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          )}
          {variant === "search" && !rightIcon && !error && (
            <Search
              className="absolute right-3 top-1/2 -translate-y-1/2 text-console-muted"
              size={18}
            />
          )}
          {error && (
            <AlertCircle
              className="absolute right-3 top-1/2 -translate-y-1/2 text-error-600"
              size={18}
            />
          )}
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

Input.displayName = "Input";
