"use client";

import { usePathname } from "next/navigation";
import { LicenseBanner } from "@/components/license/LicenseBanner";
import { AppShell } from "@/components/ui/organisms/app-shell";
import { licenseProblem, useEnterpriseLicense } from "@/lib/license";

export default function SystemLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: license } = useEnterpriseLicense();
  // The license page says the same in more detail.
  const showLicense =
    license !== undefined && licenseProblem(license) !== null && pathname !== "/system/license";

  return (
    <AppShell
      role="system"
      settingsHref="/system/settings"
      banners={showLicense ? [<LicenseBanner key="license" license={license} />] : []}
    >
      {children}
    </AppShell>
  );
}
