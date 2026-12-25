"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { AlertNotificationSettings } from "@/components/alerts/AlertNotificationSettings";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { LoadError } from "@/components/ui/molecules/load-error";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { acknowledgeAlert, alertLink, alertTitle, fetchAlerts, type AlertList } from "@/lib/alerts";
import { usePoll } from "@/lib/use-poll";

type State = "open" | "resolved";

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Unknown error");

export default function AlertsPage() {
  const [state, setState] = useState<State>("open");
  const [alerts, setAlerts] = useState<AlertList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const current = ++latestLoad.current;
    try {
      const data = await fetchAlerts(state);
      if (current !== latestLoad.current) return;
      setAlerts(data);
      setLoadError(null);
    } catch (error) {
      if (current === latestLoad.current) setLoadError(errorText(error));
    }
  }, [state]);

  useEffect(() => {
    setAlerts(null);
    void load();
  }, [load]);
  usePoll(load, false);

  const acknowledge = async (id: string) => {
    setActionError(null);
    try {
      await acknowledgeAlert(id);
    } catch (error) {
      setActionError(errorText(error));
    }
    await load();
  };

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Alerts"
          description="What is wrong on the platform now, and what was. Muxon checks once a minute."
          actions={
            <div className="flex gap-2" role="group" aria-label="Show">
              {(["open", "resolved"] as const).map((value) => (
                <Button
                  key={value}
                  variant={state === value ? "primary" : "secondary"}
                  aria-pressed={state === value}
                  onClick={() => setState(value)}
                >
                  {value === "open" ? "Open" : "Resolved"}
                </Button>
              ))}
            </div>
          }
        />
        {actionError && (
          <p role="alert" className="mb-3 text-sm text-error-600">
            {actionError}
          </p>
        )}
        <DataRegion>
          {loadError && !alerts ? (
            <LoadError what="alerts" message={loadError} onRetry={load} />
          ) : !alerts ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ) : alerts.items.length === 0 ? (
            <p className="py-10 text-center text-console-muted">
              {state === "open" ? "No open alerts" : "No resolved alerts"}
            </p>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
              {alerts.items.map((alert) => {
                const link = alertLink(alert);
                return (
                  <li key={alert.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                    <Badge variant={alert.severity === "CRITICAL" ? "error" : "warning"}>
                      {alert.severity === "CRITICAL" ? "Critical" : "Warning"}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-content">
                        {link ? (
                          <Link href={link} className="hover:underline">
                            {alertTitle(alert)}
                          </Link>
                        ) : (
                          alertTitle(alert)
                        )}
                      </p>
                      <p className="break-words text-sm text-console-muted">{alert.message}</p>
                      <p className="mt-1 text-xs text-console-muted">
                        Opened {formatDetailDate(alert.openedAt)}
                        {alert.resolvedAt && ` · Resolved ${formatDetailDate(alert.resolvedAt)}`}
                        {alert.acknowledgedAt &&
                          ` · Acknowledged ${formatDetailDate(alert.acknowledgedAt)}`}
                      </p>
                    </div>
                    {state === "open" && !alert.acknowledgedAt && (
                      <Button variant="secondary" size="sm" onClick={() => acknowledge(alert.id)}>
                        Acknowledge
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </DataRegion>
        {alerts && alerts.total > alerts.items.length && (
          <p className="mt-3 text-sm text-console-muted">
            Showing the newest {alerts.items.length} of {alerts.total.toLocaleString()} alerts.
          </p>
        )}
        <AlertNotificationSettings />
      </div>
    </div>
  );
}
