"use client";

import { motion, AnimatePresence } from "framer-motion";
import { forwardRef, useState, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownOption {
  label: string;
  value?: string;
  variant?: "default" | "danger" | "success" | "warning";
  disabled?: boolean;
  icon?: React.ReactNode;
  description?: string;
  onClick?: () => void;
}

export interface DropdownProps {
  options: DropdownOption[];
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  className?: string;
  position?: "left" | "right";
  align?: "start" | "center" | "end";
  trigger?: ReactNode;
  children?: ReactNode;
  usePortal?: boolean; // New prop to enable portal rendering
}

/** Pixels of one option, and of the menu's padding and border. */
const OPTION_HEIGHT = 36;
const MENU_FRAME = 10;

export const Dropdown = forwardRef<HTMLDivElement, DropdownProps>(
  (
    {
      options,
      value,
      onChange,
      placeholder = "Select...",
      label,
      error,
      helperText,
      disabled = false,
      leftIcon,
      rightIcon = <ChevronDown size={16} />,
      className = "",
      position = "left",
      align = "start",
      trigger,
      children,
      usePortal = false, // Default to false for backward compatibility
    },
    ref
  ) => {
    const [isOpen, setIsOpen] = useState(false);
    const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, width: 0 });
    const dropdownRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLDivElement>(null);

    const selectedOption = options.find((opt) => opt.value === value || opt.label === value);

    // Update menu position when opening
    useEffect(() => {
      if (isOpen && usePortal && triggerRef.current) {
        const rect = triggerRef.current.getBoundingClientRect();
        const menuWidth = 200; // Fixed width for context menu
        const menuHeight = options.length * OPTION_HEIGHT + MENU_FRAME;
        setMenuPosition({
          // The menu does not scroll with the page, so it moves up rather than leave the window.
          top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - menuHeight - 8)),
          left: Math.max(
            8,
            Math.min(
              position === "right" ? rect.right - menuWidth : rect.left,
              window.innerWidth - menuWidth - 8
            )
          ),
          width: menuWidth,
        });
      }
    }, [isOpen, position, usePortal, options.length]);

    useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
        if (usePortal) {
          // When using portal, check if click is outside both dropdown and trigger
          if (
            dropdownRef.current &&
            triggerRef.current &&
            !dropdownRef.current.contains(event.target as Node) &&
            !triggerRef.current.contains(event.target as Node)
          ) {
            setIsOpen(false);
          }
        } else {
          // Original behavior for non-portal mode
          if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
            setIsOpen(false);
          }
        }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [usePortal]);

    const handleSelect = (optionValue: string, option: DropdownOption) => {
      onChange?.(option.value || optionValue);
      setIsOpen(false);
    };

    const TriggerComponent = trigger || children;

    // Render the dropdown menu
    const renderDropdownMenu = () => (
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className={cn(
              "bg-surface border border-panel rounded-lg p-1 shadow-lg z-[9999]",
              usePortal ? "fixed max-h-[calc(100vh-16px)] overflow-y-auto" : "absolute mt-1",
              {
                "left-0": !usePortal && position === "left",
                "right-0": !usePortal && position === "right",
                "w-full": !usePortal,
              }
            )}
            style={
              usePortal
                ? {
                    top: `${menuPosition.top}px`,
                    left: `${menuPosition.left}px`,
                    width: `${menuPosition.width}px`,
                  }
                : {}
            }
          >
            {options.map((option) => (
              <button
                key={option.label}
                onClick={() => {
                  !option.disabled && handleSelect(option.label, option);
                  option.onClick?.();
                }}
                disabled={option.disabled}
                className={cn(
                  "w-full rounded-md px-2.5 py-2 text-left text-sm transition-colors flex items-center gap-2 whitespace-nowrap",
                  {
                    "hover:bg-sunken": !option.disabled,
                    "cursor-pointer": !option.disabled,
                    "text-error-600": option.variant === "danger",
                    "text-content": option.variant !== "danger",
                    "cursor-not-allowed opacity-50": option.disabled,
                    "bg-sunken": (option.value || option.label) === value,
                  }
                )}
              >
                {option.icon && <span className="flex-shrink-0 opacity-70">{option.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{option.label}</span>
                  {option.description && (
                    <span className="block whitespace-normal text-xs">{option.description}</span>
                  )}
                </span>
                {option.label === value && (
                  <Check size={16} className="text-primary-600 flex-shrink-0" />
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    );

    return (
      <div ref={ref} className={cn("relative", className)}>
        {label && (
          <label className="block text-sm font-medium text-content-secondary mb-1.5">{label}</label>
        )}
        <div className="relative" ref={triggerRef}>
          {TriggerComponent ? (
            <div
              onClick={(e) => {
                e.stopPropagation();
                !disabled && setIsOpen(!isOpen);
              }}
            >
              {TriggerComponent}
            </div>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                !disabled && setIsOpen(!isOpen);
              }}
              disabled={disabled}
              className={cn(
                "w-full flex items-center justify-between console-control h-9 px-3 rounded-lg text-left text-sm transition-colors",
                {
                  "cursor-not-allowed opacity-50": disabled,
                  "border-error-600": error,
                }
              )}
            >
              <span className="flex-1 truncate">
                {selectedOption ? selectedOption.label : placeholder}
              </span>
              <span className="text-console-muted">{rightIcon}</span>
            </button>
          )}
          {!usePortal && renderDropdownMenu()}
        </div>
        {usePortal &&
          isOpen &&
          createPortal(<div ref={dropdownRef}>{renderDropdownMenu()}</div>, document.body)}
        {helperText && <p className="mt-1.5 text-xs text-console-muted">{helperText}</p>}
        {error && <p className="mt-1.5 text-xs text-error-600">{error}</p>}
      </div>
    );
  }
);

Dropdown.displayName = "Dropdown";
