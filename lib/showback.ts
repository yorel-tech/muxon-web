import { saveFile } from "@/lib/save-file";
import { apiGet, apiPost } from "@/lib/api";
import type { ApprovalForecast, Approver } from "@/lib/approvals";

/** Edition capability of cost reports and price lists. */
export const SHOWBACK_CAPABILITY = "cost.showback";

export interface Cost {
  compute: number;
  storage: number;
  floatingIps: number;
  total: number;
}

export interface VmCost {
  vmId: string;
  name: string;
  tenantId: string;
  tenantName: string;
  stackId?: string | null;
  stackName?: string | null;
  datacenterName?: string | null;
  /** The last size the VM had in the month. */
  cpus: number;
  memoryMb: number;
  storageMb: number;
  hours: number;
  runningHours: number;
  deleted: boolean;
  cost: Cost;
}

export interface FloatingIpCost {
  floatingIpId: string;
  ipAddress: string;
  tenantId: string;
  tenantName: string;
  datacenterName?: string | null;
  hours: number;
  cost: Cost;
}

export interface CostReport {
  /** For example "2026-12". Months are in UTC. */
  month: string;
  complete: boolean;
  usageUntil: string;
  recordedSince: string;
  /** Null when no price list applied in the month. */
  currency?: string | null;
  fullyPriced: boolean;
  total: Cost;
  tenants: { tenantId: string; name: string; vms: number; cost: Cost }[];
  stacks: { stackId: string; name: string; vms: number; cost: Cost }[];
  vms: VmCost[];
  floatingIps: FloatingIpCost[];
}

export interface PriceListInput {
  effectiveFrom: string;
  currency: string;
  cpuPrice: number;
  memoryGbPrice: number;
  storageGbPrice: number;
  floatingIpPrice: number;
  sizePrices: { name: string; cpus: number; memoryMb: number; price: number }[];
  storageClassPrices: { storageClass: string; gbPrice: number }[];
  chargeStoppedCompute: boolean;
  note?: string | null;
}

export interface PriceList extends PriceListInput {
  id: string;
  status: "CURRENT" | "SCHEDULED" | "PAST";
  editable: boolean;
  createdBy?: string | null;
  createdAt: string;
}

export interface VmToPrice {
  cpus: number;
  memoryMb: number;
  disks: { sizeMb: number; storageClass?: string }[];
  /** The template of a new VM, for the approval rules. */
  contentItemId?: string;
  /** The VM that would get this size. Leave out for a new VM. */
  vmId?: string;
  /** The name of a new VM, for plugins. */
  name?: string;
  /** For plugins. Devices have no price. */
  devices?: { type: string; count: number }[];
}

export interface CostEstimate {
  /** False while no price list applies. */
  priced: boolean;
  currency?: string | null;
  monthlyTotal: number;
  vms: { compute: number; storage: number; total: number }[];
  approval?: ApprovalForecast | null;
  /** What plugins and approval rules would do. Added by the console. */
  preview?: RequestPreview | null;
  /** The preview could not be loaded. */
  previewFailed?: boolean;
}

export interface RequestPreview {
  outcome: "ACCEPTED" | "HELD" | "REFUSED";
  approver?: Approver | null;
  /** Why it would be refused. */
  code?: string | null;
  reasons: string[];
  /** What plugins say about the request. */
  notes: RequestNote[];
}

export interface RequestNote {
  label: string;
  text: string;
  level: "INFO" | "WARNING";
}

/** What to estimate: the endpoint and its request. */
export interface EstimateRequest {
  path: string;
  body: object;
  /** Where to ask what would happen with the request. */
  preview: { path: string; body: object };
}

/** @param tenantDatacenterGrantId where new VMs would be */
export function vmEstimate(
  tenantId: string,
  vms: VmToPrice[],
  tenantDatacenterGrantId?: string
): EstimateRequest {
  return {
    path: `/api/v1/tenants/${tenantId}/cost-estimates`,
    body: { vms: vms.map(({ name: _name, devices: _devices, ...priced }) => priced) },
    preview: {
      path: `/api/v1/tenants/${tenantId}/request-previews`,
      body: { tenantDatacenterGrantId, vms },
    },
  };
}

/** Secret inputs are not needed, because they do not change the size of a VM. */
export function blueprintEstimate(
  tenantId: string,
  blueprintId: string,
  body: {
    version?: number;
    tenantDatacenterGrantId: string;
    /** For the names of the VMs in the reasons for an approval. Leave out an invalid name. */
    stackName?: string;
    inputs: Record<string, unknown>;
  }
): EstimateRequest {
  // Only published blueprints have versions.
  const kind = body.version === undefined ? "blueprints" : "published-blueprints";
  const blueprint = `/api/v1/tenants/${tenantId}/${kind}/${blueprintId}`;
  return {
    path: `${blueprint}/cost-estimates`,
    body,
    preview: { path: `${blueprint}/request-previews`, body },
  };
}

export function estimateCost({ path, body }: EstimateRequest): Promise<CostEstimate> {
  return apiPost<CostEstimate>(path, body);
}

export function previewRequest({ preview }: EstimateRequest): Promise<RequestPreview> {
  return apiPost<RequestPreview>(preview.path, preview.body);
}

/** The estimate with what the preview says. A held request counts also when only a plugin holds it. */
export function withPreview(estimate: CostEstimate, preview: RequestPreview | null): CostEstimate {
  if (!preview) return { ...estimate, previewFailed: true };
  const approval =
    preview.outcome === "HELD"
      ? { needed: true, approver: preview.approver, reasons: preview.reasons }
      : estimate.approval;
  return { ...estimate, approval, preview };
}

/** The report of one tenant as that tenant sees it. */
export function tenantReportPath(tenantId: string, month: string): string {
  return `/api/v1/tenants/${tenantId}/showback/reports/${month}`;
}

/** The report of all tenants, or of one. */
export function platformReportPath(month: string): string {
  return `/api/v1/showback/reports/${month}`;
}

export async function downloadCsv(path: string, month: string): Promise<void> {
  const [base, query] = path.split("?");
  const csv = await apiGet<string>(`${base}/csv${query ? `?${query}` : ""}`);
  saveFile(new Blob([csv], { type: "text/csv;charset=utf-8" }), `muxon-costs-${month}.csv`);
}

export function formatMoney(amount: number, currency?: string | null): string {
  if (!currency) return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
}

/** A unit price can have more decimals than an amount, such as 0.0125 per GB. */
export function formatPrice(amount: number, currency: string): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 4,
  }).format(amount);
}

/** The current month and the ones before it, the newest first. */
export function recentMonths(count: number, now = new Date()): string[] {
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7)
  );
}

export function formatMonth(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A date without a time, such as the first day of a price list. */
export function formatDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
