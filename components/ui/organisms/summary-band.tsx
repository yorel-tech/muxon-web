"use client";

import { usageRatio } from "@/lib/capacity";
import { useProductInfo } from "@/lib/product-info-context";
import { cn } from "@/lib/utils";

export interface SummaryItem {
  label: string;
  value: string;
  hint?: string;
  /** Adds a gauge for values that are a share of a total. */
  usage?: { used: number; total: number };
}

const RING_RADIUS = 19;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function UsageRing({ ratio }: { ratio: number }) {
  return (
    <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden>
      <circle
        cx="24"
        cy="24"
        r={RING_RADIUS}
        fill="none"
        strokeWidth="4"
        className="stroke-summary-track"
      />
      {ratio > 0 && (
        <circle
          cx="24"
          cy="24"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${ratio * RING_LENGTH} ${RING_LENGTH}`}
          transform="rotate(-90 24 24)"
          className="stroke-summary-accent"
        />
      )}
      <text
        x="24"
        y="24"
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-summary-value text-[11px] font-semibold"
      >
        {Math.round(ratio * 100)}%
      </text>
    </svg>
  );
}

function UsageBar({ ratio }: { ratio: number }) {
  return (
    <div className="mt-3 h-1 overflow-hidden rounded-full bg-summary-track" aria-hidden>
      <div
        className="h-full rounded-full bg-summary-accent"
        style={{ width: `${Math.round(ratio * 100)}%` }}
      />
    </div>
  );
}

/** Key figures above a list. Core shows a quiet strip, Enterprise a dark band with ring gauges. */
export function SummaryBand({ items }: { items: SummaryItem[] }) {
  const { isEnterprise } = useProductInfo();

  return (
    <dl
      className={cn(
        "mb-6 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-summary-border bg-summary-divider shadow-surface sm:grid-cols-2",
        items.length % 3 === 0 ? "xl:grid-cols-3" : "xl:grid-cols-4"
      )}
    >
      {items.map((item) => {
        const ratio = item.usage ? usageRatio(item.usage.used, item.usage.total) : null;
        return (
          <div
            key={item.label}
            className={cn(
              "bg-summary px-5 py-4",
              isEnterprise && "flex items-center justify-between gap-4"
            )}
          >
            <div className="min-w-0">
              <dt className="text-sm text-summary-label">{item.label}</dt>
              <dd className="mt-1">
                <span className="font-display text-2xl font-semibold tabular-nums tracking-tight text-summary-value">
                  {item.value}
                </span>
                {item.hint && <span className="ml-2 text-sm text-summary-label">{item.hint}</span>}
              </dd>
              {!isEnterprise && ratio !== null && <UsageBar ratio={ratio} />}
            </div>
            {isEnterprise && ratio !== null && <UsageRing ratio={ratio} />}
          </div>
        );
      })}
    </dl>
  );
}
