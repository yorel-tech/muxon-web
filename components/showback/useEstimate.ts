"use client";

import { useEffect, useState } from "react";
import { APPROVALS } from "@/lib/approvals";
import { useProductInfo } from "@/lib/product-info-context";
import {
  estimateCost,
  previewRequest,
  SHOWBACK_CAPABILITY,
  withPreview,
  type CostEstimate,
  type EstimateRequest,
} from "@/lib/showback";

const TYPING_PAUSE_MS = 300;

/** What a request would cost, and what would happen with it. Null in Core. */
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
      const wanted: EstimateRequest = JSON.parse(key);
      // Both are a help only. Creating VMs must not depend on them.
      const [cost, preview] = await Promise.all([
        estimateCost(wanted).catch(() => null),
        previewRequest(wanted).catch(() => null),
      ]);
      const next = cost && withPreview(cost, preview);
      if (current) setEstimate(next);
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [available, key]);

  return estimate;
}
