"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { LicenseSummary } from "@/components/license/LicenseSummary";
import { LicenseUploadModal } from "@/components/license/LicenseUploadModal";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { LICENSE_QUERY_KEY, useEnterpriseLicense, type LicenseNode } from "@/lib/license";
import { useProductInfo } from "@/lib/product-info-context";

const NODE_COLUMNS: Column<LicenseNode>[] = [
  {
    key: "name",
    header: "Node",
    cell: (row) => <span className="font-medium text-content">{row.name}</span>,
    sortable: true,
  },
  { key: "provider", header: "Provider", cell: (row) => row.provider, sortable: true },
  {
    key: "sockets",
    header: "CPU sockets",
    cell: (row) => row.sockets ?? "Not reported yet, counted as 1",
    sortable: true,
  },
];

export default function LicensePage() {
  const { isEnterprise, loading } = useProductInfo();
  const { data: license, error, refetch } = useEnterpriseLicense();
  const queryClient = useQueryClient();
  const [isUploading, setIsUploading] = useState(false);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="License"
          description="Muxon Enterprise is licensed by the CPU sockets of the nodes it manages"
          actions={
            license && (
              <Button onClick={() => setIsUploading(true)} leftIcon={<Upload size={16} />}>
                Install license
              </Button>
            )
          }
        />
        {!loading && !isEnterprise ? (
          <DataRegion>
            <p className="px-5 py-12 text-center text-sm text-console-muted">
              Muxon Core needs no license.
            </p>
          </DataRegion>
        ) : license ? (
          <>
            <div className="pb-6">
              <LicenseSummary license={license} />
            </div>
            <DataRegion>
              <Table
                itemLabel="nodes"
                columns={NODE_COLUMNS}
                data={license.nodes}
                filterPlaceholder="Search by node or provider"
                emptyMessage="No nodes yet. Connect a provider to see its nodes."
              />
            </DataRegion>
          </>
        ) : error ? (
          <LoadError what="the license" message={error.message} onRetry={() => refetch()} />
        ) : (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
          </div>
        )}
        {isUploading && (
          <LicenseUploadModal
            onClose={() => setIsUploading(false)}
            onUploaded={(uploaded) => queryClient.setQueryData(LICENSE_QUERY_KEY, uploaded)}
          />
        )}
      </div>
    </div>
  );
}
