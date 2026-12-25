import { Badge, type BadgeProps } from "@/components/ui/atoms/badge";

const VARIANT: Record<string, BadgeProps["variant"]> = {
  ACTIVE: "success",
  HEALTHY: "success",
  ASSOCIATED: "success",
  AVAILABLE: "default",
  INACTIVE: "default",
  ERROR: "error",
  UNHEALTHY: "error",
};

/** Status of a networking resource or stack, in words such as "Active". */
export function ResourceStatus({ status, label }: { status: string; label?: string }) {
  const text = label ?? status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
  return <Badge variant={VARIANT[status] ?? "warning"}>{text}</Badge>;
}
