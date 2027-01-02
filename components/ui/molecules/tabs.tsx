"use client";

import { motion } from "framer-motion";
import { forwardRef, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Tab {
  id: string;
  label: string;
  content: ReactNode;
  /** Draws the content only while the tab is open. */
  lazy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  badge?: number | string;
}

export interface TabsProps {
  tabs: Tab[];
  defaultTab?: string;
  onChange?: (tabId: string) => void;
  className?: string;
  variant?: "default" | "pills" | "underline";
}

export const Tabs = forwardRef<HTMLDivElement, TabsProps>(
  ({ tabs, defaultTab, onChange, className = "", variant = "default" }: TabsProps, ref) => {
    const [activeTab, setActiveTab] = useState(defaultTab || tabs[0]?.id);

    const indicatorId = useId();

    const handleTabChange = (tabId: string) => {
      setActiveTab(tabId);
      onChange?.(tabId);
    };

    return (
      <div ref={ref} className={cn("w-full", className)}>
        {/* Tab Headers */}
        <div
          className={cn("flex space-x-1 mb-4", {
            "flex-wrap": variant === "pills",
            "border-b border-console-separator": variant === "underline",
          })}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => !tab.disabled && handleTabChange(tab.id)}
              disabled={tab.disabled}
              className={cn("relative px-3 py-2.5 text-sm font-medium transition-colors", {
                "rounded-full": variant === "pills",
                "hover:bg-sunken": !tab.disabled && variant !== "underline",
                "text-console-muted hover:text-content": !tab.disabled && activeTab !== tab.id,
                "text-console-muted opacity-60 cursor-not-allowed": tab.disabled,
                "rounded-lg text-accent-ink bg-accent-soft":
                  activeTab === tab.id && variant === "default",
                "bg-accent-soft text-accent-ink": activeTab === tab.id && variant === "pills",
                "text-accent-ink": activeTab === tab.id && variant === "underline",
              })}
            >
              <span className="flex items-center gap-2">
                {tab.icon && <span className="opacity-80">{tab.icon}</span>}
                <span>{tab.label}</span>
                {Boolean(tab.badge) && (
                  <span className="ml-2 px-2 py-0.5 text-xs bg-sunken text-console-muted rounded-full">
                    {tab.badge}
                  </span>
                )}
              </span>
              {activeTab === tab.id && variant === "underline" && (
                <motion.div
                  layoutId={indicatorId}
                  className="absolute -bottom-px left-0 right-0 h-0.5 bg-accent"
                  initial={false}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                />
              )}
            </button>
          ))}
        </div>

        {/* Tab Content - use exclusive visibility so active tab is shown (hidden + block conflict in Tailwind can hide content) */}
        <div className="relative">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className={activeTab === tab.id ? "block" : "hidden"}
              role="tabpanel"
              aria-hidden={activeTab !== tab.id}
            >
              {(!tab.lazy || activeTab === tab.id) && tab.content}
            </div>
          ))}
        </div>
      </div>
    );
  }
);

Tabs.displayName = "Tabs";
