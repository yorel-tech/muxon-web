"use client";

import { useEffect, useState } from "react";
import { useProductInfo } from "@/lib/product-info-context";
import {
  estimateCost,
  formatMoney,
  SHOWBACK_CAPABILITY,
  type CostEstimate,
  type EstimateRequest,
} from "@/lib/showback";

const TYPING_PAUSE_MS = 300;

/** What VMs like these cost in a month at today's prices. Shows nothing without a price list. */
export function MonthlyEstimate({ request }: { request: EstimateRequest | null }) {
  const { hasCapability } = useProductInfo();
  const available = hasCapability(SHOWBACK_CAPABILITY);
  const key = request && JSON.stringify(request);
  const [estimate, setEstimate] = useState<CostEstimate | null>(null);

  useEffect(() => {
    if (!available || !key) {
      setEstimate(null);
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      let next: CostEstimate | null = null;
      try {
        next = await estimateCost(JSON.parse(key));
      } catch {
        // The estimate is a help only. Creating VMs must not depend on it.
      }
      if (current) setEstimate(next);
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [available, key]);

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
