"use client";

import { forwardRef } from "react";

export interface BadgeProps {
  variant?:
    | "default"
    | "success"
    | "warning"
    | "error"
    | "destructive"
    | "info"
    | "nexus"
    | "secondary"
    | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  children: React.ReactNode;
  dot?: boolean;
}

const variantStyles: Record<string, string> = {
  default: "bg-[color:var(--status-neutral-bg)] text-[color:var(--status-neutral)]",
  success: "bg-success-100 text-success-700",
  warning: "bg-warning-100 text-warning-700",
  error: "bg-error-100 text-error-700",
  destructive: "bg-error-100 text-error-700",
  info: "bg-accent-soft text-accent-ink ring-1 ring-inset ring-accent-line",
  nexus: "bg-nexus-100 text-nexus-700",
  secondary: "bg-[color:var(--status-neutral-bg)] text-[color:var(--status-neutral)]",
  outline: "bg-transparent ring-1 ring-inset ring-border text-content-secondary",
};

const sizeStyles: Record<string, string> = {
  sm: "px-1.5 py-px text-xs",
  md: "px-2 py-0.5 text-xs",
  lg: "px-2.5 py-1 text-sm",
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  ({ variant = "default", size = "md", className = "", children, dot = false }, ref) => {
    return (
      <span
        ref={ref}
        className={`
          inline-flex items-center gap-1.5 whitespace-nowrap rounded-md font-medium
          ${variantStyles[variant]}
          ${sizeStyles[size]}
          ${className}
        `}
      >
        {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" />}
        {children}
      </span>
    );
  }
);

Badge.displayName = "Badge";
