import { Badge, type BadgeProps } from "@/components/ui/atoms/badge";
import type { DatacenterHealth, DatacenterHealthStatus } from "@/types/datacenter";

const HEALTH: Record<DatacenterHealthStatus, { label: string; variant: BadgeProps["variant"] }> = {
  HEALTHY: { label: "Healthy", variant: "success" },
  DEGRADED: { label: "Degraded", variant: "warning" },
  DOWN: { label: "Down", variant: "error" },
  MAINTENANCE: { label: "Maintenance", variant: "default" },
  UNKNOWN: { label: "Unknown", variant: "default" },
};

export function HealthBadge({ health }: { health?: DatacenterHealth }) {
  const { label, variant } = HEALTH[health?.status ?? "UNKNOWN"];
  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}

/** Ready nodes out of all nodes, for example "2 / 3". */
export function formatNodes(health?: DatacenterHealth): string {
  return health?.nodeCount ? `${health.readyNodeCount ?? 0} / ${health.nodeCount}` : "—";
}
