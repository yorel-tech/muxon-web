import { NEAR_CAPACITY, formatNumber, usageRatio } from "@/lib/capacity";
import { cn } from "@/lib/utils";

export interface CapacityMeterProps {
  label: string;
  used?: number;
  total?: number;
  format?: (value: number) => string;
  /** `inline` fits a table cell. `block` adds the label and the used and total values. */
  layout?: "inline" | "block";
}

/** Used share of a resource. Turns amber when it is nearly full. Shows no bar without a reading. */
export function CapacityMeter({
  label,
  used,
  total,
  format = formatNumber,
  layout = "block",
}: CapacityMeterProps) {
  if (!total || used === undefined) {
    return layout === "inline" ? (
      <span className="text-console-muted">—</span>
    ) : (
      <div className="flex justify-between text-sm">
        <span className="font-medium text-content">{label}</span>
        <span className="text-console-muted">{total ? "No reading yet" : "Not set"}</span>
      </div>
    );
  }

  const ratio = usageRatio(used, total);
  const percent = Math.round(ratio * 100);
  const nearlyFull = ratio >= NEAR_CAPACITY;
  const summary = `${format(used)} of ${format(total)}`;

  const bar = (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}%, ${summary}`}
      className={cn(
        "overflow-hidden rounded-full bg-border",
        layout === "inline" ? "h-1.5 w-20" : "h-2 w-full"
      )}
    >
      <div
        className={cn("h-full rounded-full", nearlyFull ? "bg-warning-500" : "bg-accent")}
        style={{ width: `${percent}%` }}
      />
    </div>
  );

  if (layout === "inline") {
    return (
      <div className="flex items-center gap-2.5" title={summary}>
        {bar}
        <span
          className={cn(
            "w-9 text-sm tabular-nums",
            nearlyFull ? "font-medium text-warning-700" : "text-content-secondary"
          )}
        >
          {percent}%
        </span>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-content">{label}</span>
        <span className="tabular-nums text-console-muted">
          {summary}
          <span
            className={cn(
              "ml-2 font-medium",
              nearlyFull ? "text-warning-700" : "text-content-secondary"
            )}
          >
            {percent}%
          </span>
        </span>
      </div>
      {bar}
    </div>
  );
}
