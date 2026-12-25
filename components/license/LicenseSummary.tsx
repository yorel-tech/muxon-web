import type { ReactNode } from "react";
import { Badge, type BadgeProps } from "@/components/ui/atoms/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { CapacityMeter } from "@/components/ui/molecules/capacity-meter";
import {
  formatDay,
  licenseProblem,
  type EnterpriseLicense,
  type LicenseState,
} from "@/lib/license";
import { cn } from "@/lib/utils";

const STATES: Record<LicenseState, { label: string; variant: BadgeProps["variant"] }> = {
  ACTIVE: { label: "Active", variant: "success" },
  EXPIRING: { label: "Expires soon", variant: "warning" },
  OVER_LIMIT_GRACE: { label: "Over the limit", variant: "warning" },
  OVER_LIMIT: { label: "Over the limit", variant: "error" },
  EXPIRED: { label: "Expired", variant: "error" },
  INVALID: { label: "Not valid", variant: "error" },
  MISSING: { label: "Not installed", variant: "error" },
};

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-console-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-content">{children}</dd>
    </div>
  );
}

export function LicenseSummary({ license }: { license: EnterpriseLicense }) {
  const { label, variant } = STATES[license.state];
  const problem = licenseProblem(license);

  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-3">
        <CardTitle>{license.customer ?? "Enterprise license"}</CardTitle>
        <Badge variant={variant}>{label}</Badge>
      </CardHeader>
      <CardContent className="space-y-5">
        {problem && (
          <p className={cn("text-sm", license.readOnly ? "text-error-700" : "text-warning-700")}>
            {problem}
            {license.problem && ` ${license.problem}.`}
          </p>
        )}
        {license.socketsLicensed === null ? (
          <Detail label="CPU sockets in use">{license.socketsUsed}</Detail>
        ) : (
          <>
            <CapacityMeter
              label="CPU sockets in use"
              used={license.socketsUsed}
              total={license.socketsLicensed}
            />
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Detail label="License ID">{license.licenseId}</Detail>
              <Detail label="Issued">{license.issuedOn && formatDay(license.issuedOn)}</Detail>
              <Detail label="Valid through">
                {license.expiresOn && formatDay(license.expiresOn)}
              </Detail>
              <Detail label="Installed">
                {license.uploadedAt &&
                  new Date(license.uploadedAt).toLocaleDateString(undefined, {
                    dateStyle: "medium",
                  })}
                {license.uploadedBy && ` by ${license.uploadedBy}`}
              </Detail>
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}
