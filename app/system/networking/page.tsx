"use client";

import { useMemo, useState } from "react";
import { EdgeNodesTab } from "@/components/networking/EdgeNodesTab";
import { FabricNetworksTab } from "@/components/networking/FabricNetworksTab";
import { PublicIpPoolsTab } from "@/components/networking/PublicIpPoolsTab";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Tabs } from "@/components/ui/molecules/tabs";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { LoadingRows } from "@/components/ui/organisms/resource-table";
import { datacenterNetworkApi, fetchAllPages } from "@/lib/api/networking";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";

const fetchDatacenters = () => fetchAllPages<{ id: string; name: string }>("/api/v1/datacenters");

function DatacenterNetworking({ datacenterId }: { datacenterId: string }) {
  const api = useMemo(() => datacenterNetworkApi(datacenterId), [datacenterId]);
  return (
    <Tabs
      variant="underline"
      tabs={[
        { id: "fabric", label: "Provider networks", content: <FabricNetworksTab api={api} /> },
        { id: "pools", label: "Public IP pools", content: <PublicIpPoolsTab api={api} /> },
        { id: "edge", label: "Edge nodes", content: <EdgeNodesTab api={api} /> },
      ]}
    />
  );
}

export default function SystemNetworkingPage() {
  const datacenters = useLoaded(fetchDatacenters);
  const [selected, setSelected] = useState("");
  const datacenterId = selected || datacenters.data?.[0]?.id;

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Networking"
          description="What a datacenter needs before tenants can create networks in it."
        />
        {!datacenters.data ? (
          datacenters.error ? (
            <LoadError
              what="datacenters"
              message={describeError(datacenters.error)}
              onRetry={datacenters.reload}
            />
          ) : (
            <LoadingRows what="datacenters" />
          )
        ) : !datacenterId ? (
          <p className="py-12 text-center text-console-muted">
            No datacenters yet. Add one first, then set up its networking here.
          </p>
        ) : (
          <>
            <div className="mb-6 max-w-xs">
              <SelectField
                label="Datacenter"
                value={datacenterId}
                onChange={setSelected}
                options={datacenters.data.map(({ id, name }) => ({ value: id, label: name }))}
              />
            </div>
            <DatacenterNetworking key={datacenterId} datacenterId={datacenterId} />
          </>
        )}
      </div>
    </div>
  );
}
