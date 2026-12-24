import { formatGb } from "@/lib/capacity";
import type { VmSpec } from "@/types/vm";

export function formatMb(mb: number): string {
  return mb < 1024 ? `${mb} MB` : formatGb(mb / 1024);
}

/** For example "2 vCPU · 4 GB". Null when the size is not known. */
export function vmSizeLabel(spec: VmSpec | null | undefined): string | null {
  const { cpus, memorySizeMb } = spec?.compute ?? {};
  const parts = [cpus ? `${cpus} vCPU` : null, memorySizeMb ? formatMb(memorySizeMb) : null].filter(
    Boolean
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}
