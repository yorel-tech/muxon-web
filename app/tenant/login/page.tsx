"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchOidcConfigIfNeeded, getUserManager, OIDC_NOT_CONFIGURED_MESSAGE } from "@lib/oidc";
import { Button } from "@/components/ui/atoms/button";
import { useProductInfo } from "@lib/product-info-context";
import { BrandLockup } from "@/components/BrandLockup";

export default function TenantLoginPage() {
  const router = useRouter();
  const { edition, loading: editionLoading } = useProductInfo();
  const isEnterprise = !editionLoading && edition.toLowerCase() === "enterprise";
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // If already authenticated, send the user to the tenant dashboard
    const checkExistingSession = async () => {
      try {
        await fetchOidcConfigIfNeeded();
        const um = getUserManager();
        const user = await um?.getUser();
        if (user) {
          router.replace("/tenant/dashboard");
        }
      } catch (e) {
        // Ignore errors here; user can still attempt login
        console.error("Error checking existing session", e);
      }
    };

    checkExistingSession();
  }, [router]);

  const handleLogin = async () => {
    setError(null);
    setIsSubmitting(true);

    try {
      const configOk = await fetchOidcConfigIfNeeded();
      if (!configOk) {
        setError(OIDC_NOT_CONFIGURED_MESSAGE);
        setIsSubmitting(false);
        return;
      }
      if (typeof window !== "undefined") {
        sessionStorage.setItem("loginType", "tenant");
      }

      const um = getUserManager();
      if (!um) {
        setError(OIDC_NOT_CONFIGURED_MESSAGE);
        setIsSubmitting(false);
        return;
      }
      await um.signinRedirect();
    } catch (err) {
      console.error("Failed to start tenant login", err);
      setError("Failed to start login. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={`min-h-screen flex items-center justify-center px-4 ${
        isEnterprise
          ? "bg-gradient-to-br from-[#15102B] via-[#2E2552] to-[#15102B]"
          : "bg-gradient-to-br from-[#DCEDFF] via-[#F7F8FA] to-[#DCEDFF]"
      }`}
    >
      <div
        className={`max-w-md w-full rounded-2xl p-8 ${
          isEnterprise
            ? "bg-white/10 backdrop-blur-xl border border-white/20"
            : "bg-surface border border-panel"
        }`}
      >
        <div className="mb-6">
          <BrandLockup tone={isEnterprise ? "onDark" : "theme"} height={36} />
          <h1
            className={`mt-4 text-xl font-semibold ${isEnterprise ? "text-white" : "text-[color:var(--text-primary)]"}`}
          >
            Tenant Login
          </h1>
          <p
            className={`text-sm ${isEnterprise ? "text-slate-300" : "text-[color:var(--text-secondary)]"}`}
          >
            Enter your tenant name to continue
          </p>
        </div>

        <div className="space-y-4">
          <p
            className={`text-sm ${isEnterprise ? "text-slate-300" : "text-[color:var(--text-secondary)]"}`}
          >
            Continue to your identity provider. You can select the tenant context after sign-in.
          </p>

          {error && (
            <div
              className={`rounded-lg border px-3 py-2 text-sm ${
                isEnterprise
                  ? "bg-error-500/10 border-error-500/60 text-error-400"
                  : "bg-error-50 border-error-200 text-error-800"
              }`}
            >
              {error}
            </div>
          )}

          <div className="flex flex-col gap-3 pt-2">
            <Button
              type="button"
              onClick={handleLogin}
              disabled={isSubmitting}
              className={
                isEnterprise
                  ? "w-full bg-accent hover:bg-accent-hover text-white border-0"
                  : "w-full bg-accent hover:bg-accent-hover text-white border-0"
              }
            >
              {isSubmitting ? "Redirecting…" : "Continue to Login"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => router.push("/")}
              disabled={isSubmitting}
              className="w-full"
            >
              Back to Home
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
