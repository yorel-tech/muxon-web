"use client";

import { Loader2 } from "lucide-react";
import { forwardRef, type ReactNode, type MouseEvent, type FocusEvent } from "react";

export interface ButtonProps {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  onFocus?: (event: FocusEvent<HTMLButtonElement>) => void;
  onBlur?: (event: FocusEvent<HTMLButtonElement>) => void;
  type?: "button" | "submit" | "reset";
  name?: string;
  value?: string;
  id?: string;
  title?: string;
  "aria-label"?: string;
  "aria-disabled"?: boolean;
}

const variantStyles: Record<string, string> = {
  primary: "border-transparent bg-accent text-white shadow-surface hover:bg-accent-hover",
  secondary:
    "border-console-control bg-console-surface text-content-secondary shadow-surface hover:bg-sunken hover:text-content",
  ghost: "border-transparent bg-transparent text-content-secondary hover:bg-sunken",
  danger: "border-transparent bg-danger text-white shadow-surface hover:bg-danger-hover",
};

const sizeStyles: Record<string, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-3.5 text-sm",
  lg: "h-10 px-5 text-base",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      disabled = false,
      className = "",
      children,
      onClick,
      onFocus,
      onBlur,
      type = "button",
      name,
      value,
      id,
      title,
      "aria-label": ariaLabel,
      "aria-disabled": ariaDisabled,
    }: ButtonProps,
    ref: React.Ref<HTMLButtonElement>
  ) => {
    const baseClasses = `
      inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium
      transition-colors duration-150
      disabled:cursor-not-allowed disabled:opacity-50
      ${variantStyles[variant]} ${sizeStyles[size]}
      ${fullWidth ? "w-full" : ""}
      ${className}
    `;

    return (
      <button
        ref={ref}
        className={baseClasses}
        disabled={disabled || isLoading}
        onClick={onClick}
        onFocus={onFocus}
        onBlur={onBlur}
        type={type}
        name={name}
        value={value}
        id={id}
        title={title}
        aria-label={ariaLabel}
        aria-disabled={ariaDisabled || disabled || isLoading}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <>
            {leftIcon && <span className="flex items-center">{leftIcon}</span>}
            {children}
            {rightIcon && <span className="flex items-center">{rightIcon}</span>}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = "Button";
