"use client";

import { useParams } from "next/navigation";
import { PluginModule } from "@/components/plugins/PluginModule";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { LoadingRows } from "@/components/ui/organisms/resource-table";
import { describeError } from "@/lib/networking";
import { useUiModules, type Portal } from "@/lib/plugin-modules";
import type { PageTenant } from "@/packages/plugin-ui";

/** The page of a plugin that the address names. */
export function PluginPage({ portal, tenant }: { portal: Portal; tenant: PageTenant | null }) {
  const params = useParams<{ name: string; module: string }>();
  const [name, id] = [params.name, params.module].map(decodeURIComponent);
  const { data, error, refetch } = useUiModules(portal, tenant?.id ?? null);
  const page = data?.find(
    (each) => each.plugin === name && each.id === id && each.place === `${portal}-navigation`
  );

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        {page ? (
          <PluginModule key={tenant?.id} module={page} tenant={tenant} />
        ) : data ? (
          <>
            <ContentPageHeader title="Page not found" />
            <p className="text-sm text-console-muted">
              The plugin is switched off, or you don&apos;t have permission to see this page.
            </p>
          </>
        ) : error ? (
          <LoadError what="page" message={describeError(error)} onRetry={() => void refetch()} />
        ) : (
          <LoadingRows what="page" />
        )}
      </div>
    </div>
  );
}
