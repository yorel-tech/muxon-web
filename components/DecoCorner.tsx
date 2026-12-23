import { useId } from "react";

/** Fine accent lines that frame the user menu in the Enterprise header. Decorative only. */
export function DecoCorner({ className = "" }: { className?: string }) {
  const id = `deco${useId().replace(/:/g, "")}`;

  return (
    <svg
      width="340"
      height="56"
      viewBox="0 0 340 56"
      fill="none"
      aria-hidden
      className={`pointer-events-none absolute right-0 top-0 text-accent ${className}`}
    >
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
      </defs>
      <g stroke={`url(#${id})`} strokeWidth="1.25">
        <path d="M0 4.5H331.5V50" />
        <path d="M70 8.5H327.5V38" />
      </g>
      <path d="M327.5 8.5 321 15" stroke="currentColor" strokeWidth="1.25" />
      <rect x="316.5" y="15.5" width="5" height="5" stroke="currentColor" />
      <g fill="currentColor">
        <circle cx="70" cy="8.5" r="1.8" opacity="0.45" />
        <circle cx="331.5" cy="50" r="1.8" />
        <circle cx="327.5" cy="38" r="1.8" />
      </g>
    </svg>
  );
}
