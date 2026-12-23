"use client";

import { forwardRef, type ReactNode } from "react";

export interface CardProps {
  children?: ReactNode;
  className?: string;
  padding?: "none" | "sm" | "md" | "lg";
  hover?: boolean;
  bordered?: boolean;
  shadow?: "none" | "sm" | "md" | "lg" | "xl";
}

const paddingStyles: Record<string, string> = {
  none: "p-0",
  sm: "p-3",
  md: "p-5",
  lg: "p-7",
};

const shadowStyles: Record<string, string> = {
  none: "",
  sm: "shadow-sm",
  md: "shadow-md",
  lg: "shadow-lg",
  xl: "shadow-xl",
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      children,
      className = "",
      padding = "md",
      hover = false,
      bordered: _bordered = false,
      shadow = "none",
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={`
          bg-surface rounded-xl border border-panel shadow-surface
          ${paddingStyles[padding]} has-[>[data-card-part]]:p-0
          ${shadowStyles[shadow]}
          ${hover ? "hover:border-accent-line" : ""}
          transition-colors duration-200
          ${className}
        `}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";

export interface CardHeaderProps {
  children: ReactNode;
  className?: string;
}

export const CardHeader = ({ children, className = "" }: CardHeaderProps) => {
  return (
    <div data-card-part className={`px-5 py-3.5 border-b border-panel ${className}`}>
      {children}
    </div>
  );
};

export interface CardContentProps {
  children: ReactNode;
  className?: string;
}

export const CardContent = ({ children, className = "" }: CardContentProps) => {
  return (
    <div data-card-part className={`p-5 ${className}`}>
      {children}
    </div>
  );
};

export interface CardFooterProps {
  children: ReactNode;
  className?: string;
}

export const CardFooter = ({ children, className = "" }: CardFooterProps) => {
  return (
    <div className={`px-5 py-3.5 border-t border-panel bg-surface rounded-b-xl ${className}`}>
      {children}
    </div>
  );
};

export interface CardTitleProps {
  children: ReactNode;
  className?: string;
}

export const CardTitle = ({ children, className = "" }: CardTitleProps) => (
  <h3 className={`text-base font-semibold text-content ${className}`}>{children}</h3>
);

export interface CardDescriptionProps {
  children: ReactNode;
  className?: string;
}

export const CardDescription = ({ children, className = "" }: CardDescriptionProps) => (
  <p className={`text-sm text-[color:var(--text-secondary)] mt-1 ${className}`}>{children}</p>
);
