import { useQuery } from "@tanstack/react-query";
import { apiGet, apiPut } from "@/lib/api";
import { useProductInfo } from "@/lib/product-info-context";

const LICENSE_URL = "/api/v1/enterprise/license";
const REFRESH_MS = 5 * 60 * 1000;

export const LICENSE_QUERY_KEY = ["enterprise-license"];

export type LicenseState =
  "MISSING" | "INVALID" | "ACTIVE" | "EXPIRING" | "EXPIRED" | "OVER_LIMIT_GRACE" | "OVER_LIMIT";

export interface LicenseNode {
  name: string;
  provider: string;
  /** Null until the hypervisor has reported it. The node then counts as one socket. */
  sockets: number | null;
}

export interface EnterpriseLicense {
  state: LicenseState;
  /** Whether Enterprise changes are refused. */
  readOnly: boolean;
  problem: string | null;
  licenseId: string | null;
  customer: string | null;
  edition: string | null;
  socketsLicensed: number | null;
  socketsUsed: number;
  issuedOn: string | null;
  /** The last valid day, in UTC. */
  expiresOn: string | null;
  graceEndsAt: string | null;
  uploadedAt: string | null;
  uploadedBy: string | null;
  nodes: LicenseNode[];
}

/** The license of this installation. Asks for it only in the Enterprise edition. */
export function useEnterpriseLicense() {
  const { isEnterprise } = useProductInfo();
  return useQuery({
    queryKey: LICENSE_QUERY_KEY,
    queryFn: () => apiGet<EnterpriseLicense>(LICENSE_URL),
    enabled: isEnterprise,
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

export function uploadLicense(license: string): Promise<EnterpriseLicense> {
  return apiPut<EnterpriseLicense>(LICENSE_URL, { license });
}

/** Formats a calendar day such as 2026-12-31, which has no time zone. */
export function formatDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

const READ_ONLY = "Enterprise features are read-only. Core features and VMs are not affected.";

function sockets(count: number): string {
  return `${count} CPU ${count === 1 ? "socket" : "sockets"}`;
}

/** Says what is wrong with the license, or what soon will be. Null when all is well. */
export function licenseProblem(license: EnterpriseLicense): string | null {
  const usage = `${sockets(license.socketsUsed)} ${license.socketsUsed === 1 ? "is" : "are"} in use, but the license covers ${license.socketsLicensed}.`;
  const expiry = license.expiresOn ? formatDay(license.expiresOn) : "";
  const graceEnd = license.graceEndsAt
    ? new Date(license.graceEndsAt).toLocaleDateString(undefined, { dateStyle: "medium" })
    : "";
  switch (license.state) {
    case "ACTIVE":
      return null;
    case "EXPIRING":
      return `The license expires after ${expiry}. Enterprise features then become read-only.`;
    case "OVER_LIMIT_GRACE":
      return `${usage} Enterprise features become read-only on ${graceEnd}.`;
    case "OVER_LIMIT":
      return `${usage} ${READ_ONLY}`;
    case "EXPIRED":
      return `The license expired after ${expiry}. ${READ_ONLY}`;
    case "INVALID":
      return `The license cannot be used. ${READ_ONLY}`;
    case "MISSING":
      return `No license is installed. ${READ_ONLY}`;
  }
}
