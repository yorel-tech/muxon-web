"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { LoadError } from "@/components/ui/molecules/load-error";
import { MetricChart } from "@/components/vm/MetricChart";
import { ApiError } from "@/lib/api";
import { formatBytes } from "@/lib/format-bytes";
import { fetchVmMetrics, type MetricRange, type VmMetricSample } from "@/lib/vm-metrics";

const RANGES: { value: MetricRange; label: string }[] = [
  { value: "hour", label: "Hour" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
];
const REFRESH_MS = 60_000;

const rate = (value: number) => `${formatBytes(Math.round(value), 1)}/s`;
const percent = (value: number) => `${value.toFixed(1)}%`;
const bytes = (value: number) => formatBytes(value, 1);

/** CPU, memory, network and disk use of one VM, as its hypervisor recorded them. */
export function VmMetricsCard({ tenantId, vmId }: { tenantId: string; vmId: string }) {
  const [range, setRange] = useState<MetricRange>("hour");
  const [samples, setSamples] = useState<VmMetricSample[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const current = ++latestLoad.current;
    try {
      const data = await fetchVmMetrics(tenantId, vmId, range);
      if (current !== latestLoad.current) return;
      setSamples(data);
      setError(null);
    } catch (e) {
      if (current === latestLoad.current) setError(e);
    }
  }, [tenantId, vmId, range]);

  useEffect(() => {
    setSamples(null);
    setError(null);
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  // The provider keeps no history, so there is nothing to offer.
  if (error instanceof ApiError && error.status === 409) return null;

  const times = samples?.map((s) => new Date(s.time)) ?? [];
  const values = (key: Exclude<keyof VmMetricSample, "time">) =>
    samples?.map((s) => s[key] ?? null) ?? [];
  const memoryTotal = Math.max(0, ...values("memoryTotalBytes").map((v) => v ?? 0));
  const formatTime = (time: Date) =>
    range === "week"
      ? time.toLocaleDateString(undefined, { month: "short", day: "numeric" })
      : time.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  return (
    <Card className="mt-6">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Usage</CardTitle>
          <div className="flex gap-1" role="group" aria-label="Time range">
            {RANGES.map(({ value, label }) => (
              <Button
                key={value}
                size="sm"
                variant={range === value ? "primary" : "secondary"}
                aria-pressed={range === value}
                onClick={() => setRange(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {error && !samples ? (
          <LoadError
            what="usage"
            message={error instanceof Error ? error.message : null}
            onRetry={load}
          />
        ) : !samples ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
          </div>
        ) : samples.length === 0 ? (
          <p className="py-8 text-center text-console-muted">No usage recorded yet</p>
        ) : (
          <div className="grid gap-8 md:grid-cols-2">
            <MetricChart
              title="CPU"
              times={times}
              formatTime={formatTime}
              format={percent}
              max={100}
              series={[{ name: "CPU", values: values("cpuPercent") }]}
            />
            <MetricChart
              title="Memory"
              times={times}
              formatTime={formatTime}
              format={bytes}
              max={memoryTotal || undefined}
              series={[{ name: "Memory", values: values("memoryUsedBytes") }]}
            />
            <MetricChart
              title="Network"
              times={times}
              formatTime={formatTime}
              format={rate}
              series={[
                { name: "In", values: values("networkInBytesPerSecond") },
                { name: "Out", values: values("networkOutBytesPerSecond") },
              ]}
            />
            <MetricChart
              title="Disk"
              times={times}
              formatTime={formatTime}
              format={rate}
              series={[
                { name: "Read", values: values("diskReadBytesPerSecond") },
                { name: "Write", values: values("diskWriteBytesPerSecond") },
              ]}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
