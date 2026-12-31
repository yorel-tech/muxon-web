"use client";

import { use } from "react";
import { ApprovalRequestPage } from "@/components/approvals/ApprovalRequestPage";

export default function ApprovalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <ApprovalRequestPage
      id={id}
      tenantId={null}
      backHref="/system/approvals"
      backLabel="approvals"
    />
  );
}
