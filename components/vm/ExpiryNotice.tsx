import { CalendarClock } from "lucide-react";
import { Card } from "@/components/ui/atoms/card";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { isExpiringSoon } from "@/lib/lease";
import type { Lease } from "@/types/vm";

/** Tells that a VM has expired or soon will, and what happens then. */
export function ExpiryNotice({ lease }: { lease: Lease }) {
  if (!lease.expired && !isExpiringSoon(lease)) return null;
  const whose = lease.source === "STACK" ? "The stack of this VM" : "This VM";
  const when = formatDetailDate(lease.expiresAt);

  return (
    <Card className="mb-6">
      <p role="status" className="flex items-start gap-2.5 text-sm text-content">
        <CalendarClock size={18} className="mt-px shrink-0 text-warning-600" aria-hidden />
        <span>
          {lease.expired
            ? `${whose} expired on ${when}. It is kept stopped until its expiry date is moved.`
            : `${whose} expires on ${when}. Then the VM is stopped.`}
          {lease.deletesAt && ` It is deleted on ${formatDetailDate(lease.deletesAt)}.`}
        </span>
      </p>
    </Card>
  );
}
