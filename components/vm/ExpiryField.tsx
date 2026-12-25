"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import {
  LEASE_RULES,
  daysFromNow,
  fetchOwnLeaseRules,
  toDateTimeInput,
  type LeaseRules,
} from "@/lib/lease";
import { useProductInfo } from "@/lib/product-info-context";

const PRESETS = [7, 30, 90];

/** The tenant's lease rules, or null in Core, which has none, and until they are loaded. */
export function useLeaseRules(tenantId: string | null): LeaseRules | null {
  const { hasCapability } = useProductInfo();
  const hasRules = hasCapability(LEASE_RULES);
  const [rules, setRules] = useState<LeaseRules | null>(null);

  useEffect(() => {
    setRules(null);
    if (!hasRules || !tenantId) return;
    let cancelled = false;
    // The rules only help to pick a date. The API checks it in any case.
    fetchOwnLeaseRules(tenantId)
      .then((loaded) => !cancelled && setRules(loaded))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasRules, tenantId]);

  return rules;
}

/** Picks an expiry date, as the value of a `datetime-local` input. */
export function ExpiryField({
  label,
  value,
  onChange,
  rules,
  hint,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rules: LeaseRules | null;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const maxDays = rules?.maxDays ?? null;
  const presets = PRESETS.filter((days) => maxDays === null || days <= maxDays);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-content-secondary">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          type="datetime-local"
          value={value}
          min={toDateTimeInput(new Date())}
          max={maxDays === null ? undefined : toDateTimeInput(daysFromNow(maxDays))}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="console-control h-9 rounded-lg px-3 text-sm disabled:opacity-50"
        />
        {presets.map((days) => (
          <Button
            key={days}
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(toDateTimeInput(daysFromNow(days)))}
          >
            {days} days
          </Button>
        ))}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-console-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
