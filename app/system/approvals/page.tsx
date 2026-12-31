"use client";

import { ApprovalRequests } from "@/components/approvals/ApprovalRequests";

export default function ApprovalsPage() {
  return (
    <ApprovalRequests
      title="Approvals"
      description="Requests of all tenants that approval rules hold. The rules are on the page of each tenant."
      tenantId={null}
      href="/system/approvals"
    />
  );
}
