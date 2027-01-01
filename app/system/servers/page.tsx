"use client";

import { ServersOverview } from "@/components/servers/ServersOverview";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { LoadingRows } from "@/components/ui/organisms/resource-table";
import { describeError } from "@/lib/networking";
import { fetchSystemInstances } from "@/lib/servers";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";

export default function ServersPage() {
  const { data, error, reload } = useLoaded(fetchSystemInstances);
  usePoll(reload, false);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Servers"
          description="The servers that Muxon itself runs on. Each service reports every 15 seconds and is missing after a minute of silence."
        />
        {data && error ? (
          <p role="alert" className="mb-3 text-sm text-error-600">
            Could not refresh this page: {describeError(error)}
          </p>
        ) : null}
        <DataRegion>
          {data ? (
            <ServersOverview data={data} />
          ) : error ? (
            <LoadError what="servers" message={describeError(error)} onRetry={reload} />
          ) : (
            <LoadingRows what="servers" />
          )}
        </DataRegion>
      </div>
    </div>
  );
}
