"use client";

import { useState, useEffect, useCallback, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Activity,
  Server,
  Cpu,
  Database,
  Settings,
  FileText,
  ArrowLeft,
  Loader2,
  HardDrive,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { DynamicContextMenu } from "@/components/DynamicContextMenu";
import { DetailRow, formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Tabs } from "@/components/ui/molecules/tabs";
import { Provider, NodeCluster, Node } from "@/types/provider";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ApiError, apiGet, executeLinkAction } from "@/lib/api";
import { formatGb } from "@/lib/capacity";
import { isProviderUnreachable, providerStatusDisplay } from "@/lib/provider-status";
import { providerTypeLabel } from "@/lib/provider-type";
import { ProviderStorageTabContent } from "@/app/system/storage-classes/components/ProviderStorageTabContent";

/** Provider actions this page can carry out. Editing needs the form on the list page. */
const PAGE_ACTIONS = ["sync", "test", "delete"];

const NODE_STATUS_VARIANT = {
  READY: "success",
  DOWN: "error",
  MAINTENANCE: "warning",
  UNKNOWN: "default",
} as const;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function listText(values?: string[]): string | undefined {
  return values?.length ? values.join(", ") : undefined;
}

interface ProviderDetailsPageProps {
  params: Promise<{ id: string }>;
}

export default function ProviderDetailsPage({ params }: ProviderDetailsPageProps) {
  const { id: providerId } = use(params);

  const [provider, setProvider] = useState<Provider | null>(null);
  // Null means the request failed, which must not look like an empty list.
  const [clusters, setClusters] = useState<NodeCluster[] | null>([]);
  const [clustersError, setClustersError] = useState<string | null>(null);
  const [nodes, setNodes] = useState<Node[] | null>([]);
  const [nodesError, setNodesError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const router = useRouter();

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setNotFound(false);
    try {
      setProvider(await apiGet<Provider>(`/api/v1/providers/${providerId}`));
    } catch (error) {
      setProvider(null);
      if (error instanceof ApiError && error.status === 404) setNotFound(true);
      else setLoadError(errorText(error));
      setIsLoading(false);
      return;
    }

    const [clusterResult, nodeResult] = await Promise.allSettled([
      apiGet<{ items?: NodeCluster[] }>(
        `/api/v1/providers/${providerId}/node-clusters?perPage=200`
      ),
      apiGet<{ items?: Node[] }>(`/api/v1/providers/${providerId}/nodes?perPage=200`),
    ]);
    if (clusterResult.status === "fulfilled") {
      setClusters(clusterResult.value?.items ?? []);
      setClustersError(null);
    } else {
      setClusters(null);
      setClustersError(errorText(clusterResult.reason));
    }
    if (nodeResult.status === "fulfilled") {
      // The nodes endpoint does not filter by the provider in its path yet, so do it here.
      setNodes((nodeResult.value?.items ?? []).filter((node) => node.provider?.id === providerId));
      setNodesError(null);
    } else {
      setNodes(null);
      setNodesError(errorText(nodeResult.reason));
    }
    setIsLoading(false);
  }, [providerId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAction = async (action: string) => {
    const link = provider?._links?.find((l) => l.rel === action);
    if (!provider || !link) return;
    if (action === "delete" && !window.confirm(`Delete provider "${provider.name}"?`)) return;

    try {
      const result = await executeLinkAction(link);
      if (action === "delete") {
        router.push("/system/providers");
        return;
      }
      if (action === "test") {
        alert(
          result?.success
            ? "Connection succeeded"
            : `Connection failed: ${result?.message ?? "no reason given"}`
        );
      } else {
        alert("Inventory sync started. Refresh this page in a moment to see the result.");
      }
      await load();
    } catch (error) {
      console.error(`Action ${action} failed:`, error);
      alert(`Failed to ${action}: ${errorText(error)}`);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-app flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!provider) {
    return (
      <div className="min-h-screen bg-app py-8">
        <Link
          href="/system/providers"
          className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6"
        >
          <ArrowLeft size={20} />
          Back to Providers
        </Link>
        <Card>
          <CardContent className="p-8 text-center">
            {notFound ? (
              <>
                <p className="text-gray-900 font-medium">Provider not found</p>
                <p className="text-sm text-gray-500 mt-2">
                  {"The provider you're looking for doesn't exist or has been deleted."}
                </p>
                <Button className="mt-4" onClick={() => router.push("/system/providers")}>
                  Back to Providers
                </Button>
              </>
            ) : (
              <LoadError what="this provider" message={loadError} onRetry={load} />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const status = providerStatusDisplay(provider.status);

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <Link
            href="/system/providers"
            className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
          >
            <ArrowLeft size={20} />
            <span className="font-medium">Back to Providers</span>
          </Link>
        </motion.div>

        {/* Title: no card, same as datacenter/tenant */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mb-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-content">
                {provider.name}
              </h1>
              {provider.description && <p className="text-gray-600 mt-1">{provider.description}</p>}
            </div>
            <DynamicContextMenu
              entity={{
                ...provider,
                _links: (provider._links ?? []).filter((l) => PAGE_ACTIONS.includes(l.rel)),
              }}
              onAction={handleAction}
            />
          </div>
        </motion.div>

        <Tabs
          variant="underline"
          defaultTab="overview"
          tabs={[
            {
              id: "overview",
              label: "Overview",
              icon: <Activity className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Overview</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="space-y-0">
                      <DetailRow label="ID" value={provider.id} />
                      <DetailRow label="Type" value={providerTypeLabel(provider.type)} />
                      <DetailRow
                        label="Status"
                        value={<Badge variant={status.variant}>{status.label}</Badge>}
                      />
                      <DetailRow label="Endpoint" value={provider.endpoint} />
                      <DetailRow label="Clusters" value={clusters?.length} />
                      <DetailRow label="Nodes" value={nodes?.length} />
                      <DetailRow
                        label="Storage classes"
                        value={listText(provider.capabilities?.supportedStorageClasses)}
                      />
                      <DetailRow
                        label="Network types"
                        value={listText(provider.capabilities?.supportedNetworkTypes)}
                      />
                      <DetailRow
                        label="CPU types"
                        value={listText(provider.capabilities?.supportedCpuTypes)}
                      />
                      <DetailRow
                        label="OS types"
                        value={listText(provider.capabilities?.supportedOsTypes)}
                      />
                      <DetailRow label="Created" value={formatDetailDate(provider.createdAt)} />
                      <DetailRow label="Updated" value={formatDetailDate(provider.updatedAt)} />
                    </div>
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "clusters",
              label: "Clusters",
              icon: <Server className="h-4 w-4" />,
              badge: clusters?.length,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Clusters</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    {!clusters ? (
                      <LoadError what="clusters" message={clustersError} onRetry={load} />
                    ) : clusters.length === 0 ? (
                      <div className="py-8 text-center text-gray-500">
                        <Server className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                        <p className="text-sm">No clusters found</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {clusters.map((cluster) => (
                          <div key={cluster.id} className="border border-gray-200 rounded-lg p-4">
                            <h4 className="font-medium text-gray-900">{cluster.name}</h4>
                            {cluster.description && (
                              <p className="text-sm text-gray-600">{cluster.description}</p>
                            )}
                            {nodes && (
                              <p className="mt-1 text-sm text-gray-500">
                                Nodes: {nodes.filter((n) => n.cluster?.id === cluster.id).length}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "nodes",
              label: "Nodes",
              icon: <Cpu className="h-4 w-4" />,
              badge: nodes?.length,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Nodes</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    {!nodes ? (
                      <LoadError what="nodes" message={nodesError} onRetry={load} />
                    ) : nodes.length === 0 ? (
                      <div className="py-8 text-center text-gray-500">
                        <Cpu className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                        <p className="text-sm">No nodes found</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {nodes.map((node) => (
                          <div key={node.id} className="border border-gray-200 rounded-lg p-4">
                            <h4 className="mb-2 font-medium text-gray-900">{node.name}</h4>
                            <DetailRow
                              label="Status"
                              value={
                                node.status && (
                                  <Badge variant={NODE_STATUS_VARIANT[node.status] ?? "default"}>
                                    {node.status.charAt(0) + node.status.slice(1).toLowerCase()}
                                  </Badge>
                                )
                              }
                            />
                            <DetailRow label="Cluster" value={node.cluster?.name} />
                            <DetailRow
                              label="CPU"
                              value={
                                node.resources?.cpu?.total
                                  ? `${node.resources.cpu.total} cores`
                                  : undefined
                              }
                            />
                            <DetailRow
                              label="Memory"
                              value={
                                node.resources?.memory?.totalMb
                                  ? formatGb(node.resources.memory.totalMb / 1024)
                                  : undefined
                              }
                            />
                            <DetailRow
                              label="Last seen"
                              value={formatDetailDate(node.lastSeenAt)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "storage",
              label: "Storage",
              icon: <HardDrive className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Storage</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <ProviderStorageTabContent
                      providerId={provider.id}
                      providerOffline={isProviderUnreachable(provider.status)}
                    />
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "vms",
              label: "VMs",
              icon: <Database className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">VMs</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="py-8 text-center text-gray-500">
                      <Database className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                      <p className="text-sm">VM management coming soon</p>
                    </div>
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "settings",
              label: "Settings",
              icon: <Settings className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Settings</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="py-8 text-center text-gray-500">
                      <Settings className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                      <p className="text-sm">Provider settings coming soon</p>
                    </div>
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "logs",
              label: "Logs",
              icon: <FileText className="h-4 w-4" />,
              content: (
                <Card bordered>
                  <CardHeader>
                    <span className="font-semibold text-gray-900">Logs</span>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="py-8 text-center text-gray-500">
                      <FileText className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                      <p className="text-sm">Provider logs coming soon</p>
                    </div>
                  </CardContent>
                </Card>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
