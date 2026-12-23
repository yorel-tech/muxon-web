import type { CSSProperties } from "react";
import { BrandMark } from "@/components/BrandMark";

/** Octagonal frame around the Muxon mark. Used only on the dark Enterprise sidebar. */
export function EnterpriseCrest({ size = 36 }: { size?: number }) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={
        {
          width: size,
          height: size,
          "--brand-mark-from": "var(--sidebar-active-fg)",
          "--brand-mark-to": "var(--sidebar-badge-fg)",
        } as CSSProperties
      }
    >
      <svg
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden
        className="absolute inset-0 h-full w-full text-sidebar-badge-fg"
      >
        <path
          d="M11 1h14l10 10v14L25 35H11L1 25V11Z"
          fill="var(--sidebar-active-bg)"
          stroke="currentColor"
          strokeWidth="1.25"
        />
        <path
          d="M12.2 4h11.6L32 12.2v11.6L23.8 32H12.2L4 23.8V12.2Z"
          stroke="currentColor"
          strokeWidth="0.75"
          opacity="0.4"
        />
      </svg>
      <BrandMark size={Math.round(size * 0.5)} className="relative" />
    </span>
  );
}
