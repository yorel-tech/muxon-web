"use client";

import { use } from "react";
import { ApprovalRequestPage } from "@/components/approvals/ApprovalRequestPage";
import { useTenantId } from "@/lib/use-tenant-id";

export default function TenantApprovalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { tenantId } = useTenantId();
  if (!tenantId) return null;
  return (
    <ApprovalRequestPage
      id={id}
      tenantId={tenantId}
      backHref="/tenant/approvals"
      backLabel="approvals"
    />
  );
}
