import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BannerProps {
  tone?: "warning" | "error";
  children: ReactNode;
  action?: ReactNode;
}

/** One line under the header, for the banners of AppShell. */
export function Banner({ tone = "warning", children, action }: BannerProps) {
  return (
    <div
      className={cn(
        "flex h-full items-center justify-between gap-4 border-b px-5 text-sm",
        tone === "error"
          ? "border-error-200 bg-error-50 text-error-700"
          : "border-warning-200 bg-warning-50 text-warning-700"
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <TriangleAlert size={18} className="shrink-0" aria-hidden />
        <p role="status" className="truncate">
          {children}
        </p>
      </div>
      {action}
    </div>
  );
}
