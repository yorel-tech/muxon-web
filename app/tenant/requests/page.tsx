"use client";

import { ApprovalRequests } from "@/components/approvals/ApprovalRequests";
import { useTenantId } from "@/lib/use-tenant-id";

export default function MyRequestsPage() {
  const { tenantId } = useTenantId();
  if (!tenantId) return null;
  return (
    <ApprovalRequests
      title="My requests"
      description="Requests of yours that needed approval, and what became of them. One that nobody decides about ends by itself."
      tenantId={tenantId}
      href="/tenant/requests"
      mine
    />
  );
}
