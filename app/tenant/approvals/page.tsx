"use client";

import { ApprovalRequests } from "@/components/approvals/ApprovalRequests";
import { useTenantId } from "@/lib/use-tenant-id";

export default function TenantApprovalsPage() {
  const { tenantId } = useTenantId();
  if (!tenantId) return null;
  return (
    <ApprovalRequests
      title="Approvals"
      description="Requests that the approval rules of this tenant hold. Nobody can approve their own."
      tenantId={tenantId}
      href="/tenant/approvals"
    />
  );
}
