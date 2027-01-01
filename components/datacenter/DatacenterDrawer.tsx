"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Maximize2 } from "lucide-react";
import { HealthBadge, formatNodes } from "@/components/datacenter/HealthBadge";
import { DetailRow, formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { CapacityMeter } from "@/components/ui/molecules/capacity-meter";
import { Drawer } from "@/components/ui/organisms/drawer";
import { apiGet } from "@/lib/api";
import { formatGb, measuredCapacity } from "@/lib/capacity";
import { providerTypeLabel } from "@/lib/provider-type";
import type { DatacenterDetail } from "@/types/datacenter";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-7 last:mb-0">
      <h3 className="mb-3 text-sm font-semibold text-content">{title}</h3>
      {children}
    </section>
  );
}

function TagList({ values }: { values?: string[] }) {
  if (!values?.length) return <>—</>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <Badge key={value}>{value}</Badge>
      ))}
    </span>
  );
}

export function DatacenterDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const [datacenter, setDatacenter] = useState<DatacenterDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDatacenter(null);
    setError(null);
    apiGet(`/api/v1/datacenters/${id}`)
      .then((data) => {
        if (!cancelled) setDatacenter(data as DatacenterDetail);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load datacenter");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // The drawer and the full page share a URL, so only a document load leaves the drawer.
  const openFullPage = () => window.location.assign(`/system/datacenters/${id}`);

  const capacity = datacenter && measuredCapacity(datacenter);
  const settings = datacenter?.settings;

  return (
    <Drawer
      title={datacenter?.name ?? "Datacenter"}
      subtitle={
        datacenter && (
          <span className="flex flex-wrap items-center gap-2">
            <HealthBadge health={datacenter.health} />
            {settings?.providerType && (
              <Badge variant="info">{providerTypeLabel(settings.providerType)}</Badge>
            )}
            {datacenter.description}
          </span>
        )
      }
      onClose={onClose}
      actions={
        <button
          type="button"
          onClick={openFullPage}
          aria-label="Open full page"
          title="Open full page"
          className="rounded-lg p-2 text-console-muted transition-colors hover:bg-sunken hover:text-content"
        >
          <Maximize2 size={16} />
        </button>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={openFullPage}>Open full page</Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="rounded-lg bg-error-50 px-4 py-3 text-sm text-error-700">
          {error}
        </p>
      ) : !datacenter ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading datacenter">
          <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
        </div>
      ) : (
        <>
          <Section title="Capacity">
            <div className="space-y-4">
              <CapacityMeter label="CPU" used={capacity?.usedCpus} total={capacity?.totalCpus} />
              <CapacityMeter
                label="Memory"
                used={capacity?.usedMemoryGb}
                total={capacity?.totalMemoryGb}
                format={formatGb}
              />
              <CapacityMeter
                label="Storage"
                used={capacity?.usedStorageGb}
                total={capacity?.totalStorageGb}
                format={formatGb}
              />
            </div>
          </Section>
          <Section title="Details">
            <DetailRow
              label="ID"
              value={<span className="break-all font-mono text-xs">{datacenter.id}</span>}
            />
            <DetailRow
              label="Node cluster"
              value={datacenter.nodeCluster?.name ?? datacenter.nodeCluster?.id}
            />
            <DetailRow label="Nodes ready" value={formatNodes(datacenter.health)} />
            <DetailRow label="Usage read" value={formatDetailDate(datacenter.usage?.measuredAt)} />
            <DetailRow label="Fabric networks" value={datacenter.fabricNetworkCount} />
            <DetailRow label="Public IP pools" value={datacenter.publicIpPoolCount} />
            <DetailRow label="Created" value={formatDetailDate(datacenter.createdAt)} />
            <DetailRow label="Updated" value={formatDetailDate(datacenter.updatedAt)} />
          </Section>
          <Section title="Classes and networks">
            <DetailRow label="VM classes" value={<TagList values={settings?.vmClasses} />} />
            <DetailRow
              label="Storage classes"
              value={<TagList values={settings?.storageClasses} />}
            />
            <DetailRow
              label="Default storage class"
              value={settings?.defaultStorageClass || "None"}
            />
            <DetailRow
              label="Network domains"
              value={<TagList values={settings?.networkDomains} />}
            />
          </Section>
        </>
      )}
    </Drawer>
  );
}
