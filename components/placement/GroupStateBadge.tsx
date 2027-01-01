import { Badge } from "@/components/ui/atoms/badge";
import { GROUP_STATE, type GroupState } from "@/lib/placement";

/** Whether the rule of a placement group is met. */
export function GroupStateBadge({ state }: { state: GroupState }) {
  const { label, variant } = GROUP_STATE[state];
  return <Badge variant={variant}>{label}</Badge>;
}
