"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Download, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Select } from "@/components/ui/atoms/select";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Tabs } from "@/components/ui/molecules/tabs";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { SummaryBand } from "@/components/ui/organisms/summary-band";
import { Table, type Column } from "@/components/ui/organisms/table";
import { apiGet } from "@/lib/api";
import {
  downloadCsv,
  formatMoney,
  formatMonth,
  recentMonths,
  type Cost,
  type CostReport,
  type FloatingIpCost,
  type VmCost,
} from "@/lib/showback";
import { formatMb } from "@/lib/vm";

const MONTHS_SHOWN = 24;

export interface CostReportViewProps {
  title: string;
  description: string;
  /** Path of the report of a month. Null while it is not known which report to show. */
  reportPath: ((month: string) => string) | null;
  /** Extra controls beside the month, such as a tenant filter. */
  filters?: ReactNode;
  /** Called when a row in the list of tenants is chosen. */
  onTenantSelect?: (tenantId: string) => void;
}

function costColumns(currency?: string | null): Column<{ cost: Cost }>[] {
  const column = (key: keyof Cost, header: string): Column<{ cost: Cost }> => ({
    key,
    header,
    sortable: true,
    sortValue: (row) => row.cost[key],
    cell: (row) => (
      <span className={key === "total" ? "font-semibold tabular-nums" : "tabular-nums"}>
        {formatMoney(row.cost[key], currency)}
      </span>
    ),
  });
  return [
    column("compute", "Compute"),
    column("storage", "Storage"),
    column("floatingIps", "Floating IPs"),
    column("total", "Total"),
  ];
}

function vmColumns(currency?: string | null): Column<VmCost>[] {
  return [
    {
      key: "name",
      header: "VM",
      sortable: true,
      cell: (vm) => (
        <span className="flex items-center gap-2 font-medium text-content">
          {vm.name}
          {vm.deleted && <Badge size="sm">Deleted</Badge>}
        </span>
      ),
    },
    { key: "stackName", header: "Stack", sortable: true, cell: (vm) => vm.stackName ?? "—" },
    {
      key: "size",
      header: "Last size",
      cell: (vm) => `${vm.cpus} vCPU · ${formatMb(vm.memoryMb)} · ${formatMb(vm.storageMb)} disk`,
    },
    {
      key: "runningHours",
      header: "Hours running",
      sortable: true,
      cell: (vm) => (
        <span className="tabular-nums">
          {Math.round(vm.runningHours)} of {Math.round(vm.hours)}
        </span>
      ),
    },
    ...costColumns(currency).filter((column) => column.key !== "floatingIps"),
  ] as Column<VmCost>[];
}

function floatingIpColumns(currency?: string | null): Column<FloatingIpCost>[] {
  return [
    { key: "ipAddress", header: "Address", sortable: true, cell: (ip) => ip.ipAddress },
    { key: "datacenterName", header: "Datacenter", cell: (ip) => ip.datacenterName ?? "—" },
    { key: "hours", header: "Hours allocated", sortable: true, cell: (ip) => Math.round(ip.hours) },
    ...costColumns(currency).filter((column) => column.key === "total"),
  ] as Column<FloatingIpCost>[];
}

function groupColumns(what: string, currency?: string | null) {
  return [
    {
      key: "name",
      header: what,
      sortable: true,
      cell: (row: { name: string }) => <span className="font-medium text-content">{row.name}</span>,
    },
    { key: "vms", header: "VMs", sortable: true, cell: (row: { vms: number }) => row.vms },
    ...costColumns(currency),
  ];
}

/** What limits the figures of this month, so that a low total is not misread. */
function notesOn(report: CostReport): string[] {
  const notes: string[] = [];
  const monthStart = `${report.month}-01T00:00:00Z`;
  if (!report.currency) {
    notes.push("No price list applied in this month, so it shows usage without cost.");
  } else if (!report.fullyPriced) {
    notes.push("Part of this month was before the first price list and has no cost.");
  }
  if (new Date(report.recordedSince) > new Date(monthStart)) {
    notes.push(
      `Usage has been recorded since ${new Date(report.recordedSince).toLocaleString()}. Earlier usage is not included.`
    );
  }
  if (!report.complete) {
    notes.push(
      `This month is not over. The report covers usage until ${new Date(report.usageUntil).toLocaleString()}.`
    );
  }
  return notes;
}

function ReportTables({
  report,
  onTenantSelect,
}: {
  report: CostReport;
  onTenantSelect?: (tenantId: string) => void;
}) {
  const { currency } = report;
  if (onTenantSelect) {
    return (
      <Table
        itemLabel="tenants"
        columns={groupColumns("Tenant", currency)}
        data={report.tenants}
        getRowId={(row) => row.tenantId}
        onRowClick={(row) => onTenantSelect(row.tenantId)}
        emptyMessage="No usage in this month."
      />
    );
  }
  return (
    <Tabs
      variant="underline"
      tabs={[
        {
          id: "vms",
          label: "VMs",
          badge: report.vms.length || undefined,
          content: (
            <Table
              itemLabel="VMs"
              columns={vmColumns(currency)}
              data={report.vms}
              getRowId={(vm) => vm.vmId}
              emptyMessage="No VMs in this month."
            />
          ),
        },
        {
          id: "stacks",
          label: "Stacks",
          badge: report.stacks.length || undefined,
          content: (
            <Table
              itemLabel="stacks"
              columns={groupColumns("Stack", currency).filter((c) => c.key !== "floatingIps")}
              data={report.stacks}
              getRowId={(stack) => stack.stackId}
              emptyMessage="No VMs of a stack in this month."
            />
          ),
        },
        {
          id: "floating-ips",
          label: "Floating IPs",
          badge: report.floatingIps.length || undefined,
          content: (
            <Table
              itemLabel="floating IPs"
              columns={floatingIpColumns(currency)}
              data={report.floatingIps}
              getRowId={(ip) => ip.floatingIpId}
              emptyMessage="No floating IPs in this month."
            />
          ),
        },
      ]}
    />
  );
}

/** Cost of a month, for all tenants or for one. */
export function CostReportView({
  title,
  description,
  reportPath,
  filters,
  onTenantSelect,
}: CostReportViewProps) {
  const [months] = useState(() => recentMonths(MONTHS_SHOWN));
  const [month, setMonth] = useState(months[0]);
  const [loaded, setLoaded] = useState<{ path: string; report: CostReport } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const path = reportPath?.(month) ?? null;
  // Never show the report of one month or tenant under the name of another.
  const report = loaded?.path === path ? loaded?.report : undefined;

  const load = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (!path) return;
      setError(null);
      setDownloadError(null);
      try {
        const next = await apiGet<CostReport>(path);
        if (isCurrent()) setLoaded({ path, report: next });
      } catch (e) {
        if (isCurrent()) setError(e instanceof Error ? e.message : "Unknown error");
      }
    },
    [path]
  );

  useEffect(() => {
    let current = true;
    void load(() => current);
    return () => {
      current = false;
    };
  }, [load]);

  const download = async () => {
    if (!path) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadCsv(path, month);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "Failed to download the report");
    } finally {
      setIsDownloading(false);
    }
  };

  const notes = report ? notesOn(report) : [];

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title={title}
          description={description}
          actions={
            <>
              {filters}
              <Select
                aria-label="Month"
                value={month}
                onChange={setMonth}
                options={months.map((value) => ({ value, label: formatMonth(value) }))}
              />
              <Button
                variant="secondary"
                leftIcon={<Download size={16} />}
                onClick={download}
                disabled={!report || isDownloading}
              >
                {isDownloading ? "Downloading…" : "Download CSV"}
              </Button>
            </>
          }
        />
        {downloadError && (
          <p role="alert" className="mb-4 text-sm text-error-600">
            {downloadError}
          </p>
        )}
        {error ? (
          <DataRegion>
            <LoadError what="the cost report" message={error} onRetry={() => void load()} />
          </DataRegion>
        ) : !report ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
          </div>
        ) : (
          <>
            <SummaryBand
              items={[
                {
                  label: report.complete ? "Total" : "Total so far",
                  value: formatMoney(report.total.total, report.currency),
                },
                { label: "Compute", value: formatMoney(report.total.compute, report.currency) },
                { label: "Storage", value: formatMoney(report.total.storage, report.currency) },
                {
                  label: "Floating IPs",
                  value: formatMoney(report.total.floatingIps, report.currency),
                },
              ]}
            />
            {notes.length > 0 && (
              <ul className="mb-4 space-y-1 text-sm text-console-muted">
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
            <DataRegion>
              <ReportTables report={report} onTenantSelect={onTenantSelect} />
            </DataRegion>
          </>
        )}
      </div>
    </div>
  );
}
