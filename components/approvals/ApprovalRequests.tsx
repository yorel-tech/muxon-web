"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Select } from "@/components/ui/atoms/select";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import type { Column } from "@/components/ui/organisms/table";
import {
  describeChange,
  describeRequest,
  fetchRequests,
  LIST_SIZE,
  requestsPath,
  STATUSES,
  type ApprovalRequest,
  type ApprovalStatus,
} from "@/lib/approvals";
import { formatMoney } from "@/lib/showback";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";

const STATUS_OPTIONS = [
  { value: "", label: "All" },
  ...Object.entries(STATUSES).map(([value, { label }]) => ({ value, label })),
];

/** A list of approval requests: the user's own, those of a tenant, or those of all tenants. */
export function ApprovalRequests({
  title,
  description,
  tenantId,
  href,
  mine = false,
}: {
  title: string;
  description: string;
  /** Null for all tenants. */
  tenantId: string | null;
  /** This page. The requests are below it. */
  href: string;
  mine?: boolean;
}) {
  const [status, setStatus] = useState<ApprovalStatus | "">(mine ? "" : "WAITING");
  const load = useCallback(
    () => fetchRequests(requestsPath(tenantId), { status, mine }),
    [tenantId, status, mine]
  );
  const { data, ...loaded } = useLoaded(load);
  usePoll(loaded.reload, false);

  const columns: Column<ApprovalRequest>[] = [
    {
      key: "targetName",
      header: "Request",
      sortable: true,
      cell: (row) => (
        <Link
          href={`${href}/${row.id}`}
          className="font-medium text-content hover:text-accent-ink hover:underline"
        >
          {describeRequest(row)}
        </Link>
      ),
    },
    ...(tenantId
      ? []
      : [
          {
            key: "tenantName",
            header: "Tenant",
            sortable: true,
            cell: (row: ApprovalRequest) => row.tenantName ?? "Platform",
          },
        ]),
    ...(mine
      ? []
      : [
          {
            key: "requester",
            header: "Requester",
            sortable: true,
            cell: (row: ApprovalRequest) => row.requester,
          },
        ]),
    { key: "change", header: "Change", cell: describeChange },
    {
      key: "monthlyCost",
      header: "Per month",
      sortable: true,
      cell: (row) => (
        <span className="tabular-nums">
          {row.monthlyCost == null ? "—" : formatMoney(row.monthlyCost, row.currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <Badge variant={STATUSES[row.status].variant}>{STATUSES[row.status].label}</Badge>
      ),
    },
    {
      key: "createdAt",
      header: "Sent",
      sortable: true,
      cell: (row) => formatDetailDate(row.createdAt),
    },
  ];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title={title}
          description={description}
          actions={
            <Select
              aria-label="Status"
              placeholder=""
              options={STATUS_OPTIONS}
              value={status}
              onChange={(value) => setStatus(value as ApprovalStatus | "")}
            />
          }
        />
        <DataRegion>
          <ResourceTable
            what="requests"
            loaded={{ ...loaded, data: data?.items ?? null }}
            columns={columns}
            filterPlaceholder="Search by name or requester"
            emptyMessage={
              status === "WAITING"
                ? "Nothing waits for approval."
                : mine && !status
                  ? "None of your requests needed approval so far."
                  : "No requests with this status."
            }
          />
          {data && data.total > data.items.length && (
            <p className="mt-3 text-sm text-console-muted">
              These are the newest {LIST_SIZE} of {data.total} requests.
            </p>
          )}
        </DataRegion>
      </div>
    </div>
  );
}
