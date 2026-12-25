import Link from "next/link";
import { Banner } from "@/components/ui/molecules/banner";
import { licenseProblem, type EnterpriseLicense } from "@/lib/license";

export function LicenseBanner({ license }: { license: EnterpriseLicense }) {
  return (
    <Banner
      tone={license.readOnly ? "error" : "warning"}
      action={
        <Link href="/system/license" className="shrink-0 font-medium underline underline-offset-2">
          View license
        </Link>
      }
    >
      {licenseProblem(license)}
    </Banner>
  );
}
