"use client";

import { useEffect, useState } from "react";
import { APPROVALS } from "@/lib/approvals";
import { useProductInfo } from "@/lib/product-info-context";
import {
  estimateCost,
  SHOWBACK_CAPABILITY,
  type CostEstimate,
  type EstimateRequest,
} from "@/lib/showback";

const TYPING_PAUSE_MS = 300;

/** What a request would cost, and whether it would need approval. Null in Core. */
export function useEstimate(request: EstimateRequest | null): CostEstimate | null {
  const { hasCapability } = useProductInfo();
  const available = hasCapability(SHOWBACK_CAPABILITY) || hasCapability(APPROVALS);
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

  return estimate;
}
