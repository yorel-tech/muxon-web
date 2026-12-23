"use client";

/**
 * Single row for entity detail sections (label + value).
 * Used consistently across Datacenter, Tenant, and Provider detail pages.
 */
export function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-x-4 border-b border-console-separator py-2.5 last:border-0">
      <span className="w-36 shrink-0 text-sm text-console-muted">{label}</span>
      <span className="min-w-0 flex-1 break-words text-sm text-content">{value ?? "—"}</span>
    </div>
  );
}

export function formatDetailDate(s: string | undefined | null): string {
  if (!s) return "—";
  try {
    return new Date(s).toLocaleString();
  } catch {
    return s;
  }
}
