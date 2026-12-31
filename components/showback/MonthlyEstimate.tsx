"use client";

import { formatMoney, type CostEstimate } from "@/lib/showback";

/** What VMs like these cost in a month at today's prices. Shows nothing without a price list. */
export function MonthlyEstimate({ estimate }: { estimate: CostEstimate | null }) {
  if (!estimate?.priced) return null;
  const compute = estimate.vms.reduce((sum, vm) => sum + vm.compute, 0);
  const storage = estimate.vms.reduce((sum, vm) => sum + vm.storage, 0);

  return (
    <div
      aria-live="polite"
      className="mt-4 flex items-baseline justify-between gap-4 rounded-lg bg-sunken px-4 py-3 text-sm"
    >
      <span className="text-content-secondary">
        Estimated cost{estimate.vms.length > 1 && ` of ${estimate.vms.length} VMs`}
        <span className="block text-xs text-console-muted">
          Running all month at today&apos;s prices: compute{" "}
          {formatMoney(compute, estimate.currency)}, storage{" "}
          {formatMoney(storage, estimate.currency)}
        </span>
      </span>
      <span className="whitespace-nowrap text-base font-semibold tabular-nums text-content">
        {formatMoney(estimate.monthlyTotal, estimate.currency)} / month
      </span>
    </div>
  );
}
