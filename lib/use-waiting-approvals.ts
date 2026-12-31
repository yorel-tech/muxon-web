"use client";

import { useCallback, useEffect, useState } from "react";
import { APPROVALS, APPROVALS_CHANGED, countAwaiting, requestsPath } from "@/lib/approvals";
import { useCapabilities } from "@/lib/capabilities-context";
import { useProductInfo } from "@/lib/product-info-context";
import { usePoll } from "@/lib/use-poll";

/** How many requests wait for the user's decision, in the open tenant or in the system portal. */
export function useWaitingApprovals(role: "system" | "tenant", tenantId: string | null): number {
  const { hasCapability } = useProductInfo();
  const { can } = useCapabilities();
  const isSystem = role === "system";
  const path =
    hasCapability(APPROVALS) &&
    can("approval", isSystem ? "decideAny" : "decide") &&
    (isSystem || tenantId)
      ? requestsPath(isSystem ? null : tenantId)
      : null;
  const [seen, setSeen] = useState<{ path: string; count: number } | null>(null);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const count = await countAwaiting(path);
      setSeen({ path, count });
    } catch {
      // The number is a help only. The page itself says when it cannot load.
    }
  }, [path]);

  useEffect(() => {
    void load();
    window.addEventListener(APPROVALS_CHANGED, load);
    return () => window.removeEventListener(APPROVALS_CHANGED, load);
  }, [load]);
  usePoll(load, false);

  return seen && seen.path === path ? seen.count : 0;
}
