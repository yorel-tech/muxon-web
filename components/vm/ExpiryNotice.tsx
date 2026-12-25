import { CalendarClock } from "lucide-react";
import { Card } from "@/components/ui/atoms/card";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { isExpiringSoon } from "@/lib/lease";
import type { Lease } from "@/types/vm";

/** Tells that a VM or stack has expired or soon will, and what happens then. */
export function ExpiryNotice({ lease, kind }: { lease: Lease; kind: "VM" | "STACK" }) {
  if (!lease.expired && !isExpiringSoon(lease)) return null;
  const [whose, stopped, deleted] =
    kind === "STACK"
      ? ["This stack", "its VMs are", "They are"]
      : [lease.source === "STACK" ? "The stack of this VM" : "This VM", "the VM is", "It is"];
  const when = formatDetailDate(lease.expiresAt);

  return (
    <Card className="mb-6">
      <p role="status" className="flex items-start gap-2.5 text-sm text-content">
        <CalendarClock size={18} className="mt-px shrink-0 text-warning-600" aria-hidden />
        <span>
          {lease.expired
            ? `${whose} expired on ${when}. Until its expiry date is moved, ${stopped} kept stopped.`
            : `${whose} expires on ${when}. Then ${stopped} stopped.`}
          {lease.deletesAt && ` ${deleted} deleted on ${formatDetailDate(lease.deletesAt)}.`}
        </span>
      </p>
    </Card>
  );
}
