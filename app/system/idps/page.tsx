"use client";

import { useState, useEffect } from "react";
import { DirectorySection } from "@/components/identity/DirectorySection";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Loader2 } from "lucide-react";
import { IdpTable } from "@/components/idp/IdpTable";
import { fetchConfiguredIdp, type IdpServer } from "@/lib/idp";

export default function IdpsPage() {
  const [idpServers, setIdpServers] = useState<IdpServer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Fetch the identity provider on mount
  useEffect(() => {
    fetchIdpData();
  }, []);

  const fetchIdpData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const idp = await fetchConfiguredIdp();
      setIdpServers(idp ? [idp] : []);
    } catch (error) {
      console.error("Error fetching IDP data:", error);
      setIdpServers([]);
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Identity Provider"
          description="Where your users are managed and sign in"
        />

        <section className="mb-10">
          <h2 className="mb-3 text-lg font-semibold text-[color:var(--text-primary)]">Settings</h2>
          <DataRegion>
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
              </div>
            ) : loadError ? (
              <LoadError what="identity providers" message={loadError} onRetry={fetchIdpData} />
            ) : (
              <IdpTable servers={idpServers} onChanged={fetchIdpData} />
            )}
          </DataRegion>
        </section>

        <DirectorySection />
      </div>
    </div>
  );
}
