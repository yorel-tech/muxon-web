"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Input } from "@/components/ui/atoms/input";
import { Label } from "@/components/ui/atoms/label";
import { LoadError } from "@/components/ui/molecules/load-error";
import {
  fetchNotificationSettings,
  saveNotificationSettings,
  sendTestAlert,
  type AlertSeverity,
  type NotificationSettings,
} from "@/lib/alerts";

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Unknown error");

/** Where alerts are sent: email, through the saved mail server, and a webhook. */
export function AlertNotificationSettings() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [recipients, setRecipients] = useState("");
  const [secret, setSecret] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const show = useCallback((loaded: NotificationSettings) => {
    setSettings(loaded);
    setRecipients((loaded.emailRecipients ?? []).join(", "));
    setSecret("");
    setUnsaved(false);
  }, []);

  const load = useCallback(() => {
    setLoadError(null);
    fetchNotificationSettings()
      .then(show)
      .catch((error) => setLoadError(errorText(error)));
  }, [show]);

  useEffect(load, [load]);

  const change = (changes: Partial<NotificationSettings>) => {
    setSettings((current) => current && { ...current, ...changes });
    setUnsaved(true);
    setResult(null);
  };

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setResult(null);
    try {
      setResult({ ok: true, message: await action() });
    } catch (error) {
      setResult({ ok: false, message: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    void run(async () => {
      show(
        await saveNotificationSettings({
          emailEnabled: settings.emailEnabled,
          emailRecipients: recipients.split(/[,;\s]+/).filter(Boolean),
          webhookEnabled: settings.webhookEnabled,
          webhookUrl: settings.webhookUrl ?? "",
          // Left out, the stored secret stays.
          webhookSecret: secret || undefined,
          minimumSeverity: settings.minimumSeverity,
        })
      );
      return "Saved.";
    });
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
      </CardHeader>
      <CardContent>
        {loadError ? (
          <LoadError what="notification settings" message={loadError} onRetry={load} />
        ) : !settings ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
          </div>
        ) : (
          <form onSubmit={save} className="max-w-2xl space-y-5">
            <fieldset className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-content">
                <input
                  type="checkbox"
                  checked={settings.emailEnabled}
                  onChange={(e) => change({ emailEnabled: e.target.checked })}
                />
                Send email
              </label>
              <Label htmlFor="alertRecipients">Recipients, separated by commas</Label>
              <Input
                id="alertRecipients"
                value={recipients}
                onChange={(e) => {
                  setRecipients(e.target.value);
                  change({});
                }}
                placeholder="ops@example.com"
              />
              <p className="text-sm text-console-muted">
                Uses the mail server in System Settings, which must have email turned on.
              </p>
            </fieldset>

            <fieldset className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-content">
                <input
                  type="checkbox"
                  checked={settings.webhookEnabled}
                  onChange={(e) => change({ webhookEnabled: e.target.checked })}
                />
                Call a webhook
              </label>
              <Label htmlFor="alertWebhook">URL</Label>
              <Input
                id="alertWebhook"
                value={settings.webhookUrl ?? ""}
                onChange={(e) => change({ webhookUrl: e.target.value })}
                placeholder="https://example.com/hooks/muxon"
              />
              <Label htmlFor="alertSecret">Signing secret</Label>
              <Input
                id="alertSecret"
                type="password"
                value={secret}
                onChange={(e) => {
                  setSecret(e.target.value);
                  change({});
                }}
                placeholder={settings.webhookSecretSet ? "Saved. Type to replace it." : "Optional"}
              />
              <p className="text-sm text-console-muted">
                Each call carries an X-Muxon-Signature header made with this secret. Changing the
                URL removes the saved secret.
              </p>
            </fieldset>

            <div>
              <Label htmlFor="alertSeverity">Send</Label>
              <select
                id="alertSeverity"
                value={settings.minimumSeverity}
                onChange={(e) => change({ minimumSeverity: e.target.value as AlertSeverity })}
                className="block rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-content dark:border-gray-700 dark:bg-gray-900"
              >
                <option value="WARNING">Warnings and critical alerts</option>
                <option value="CRITICAL">Critical alerts only</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy || !unsaved}>
                Save
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy || unsaved || !(settings.emailEnabled || settings.webhookEnabled)}
                onClick={() =>
                  void run(async () => {
                    await sendTestAlert();
                    return "Every enabled channel accepted the test alert.";
                  })
                }
              >
                Send test alert
              </Button>
              {unsaved && <span className="text-sm text-console-muted">Not saved yet.</span>}
            </div>
            {result && (
              <p
                role={result.ok ? "status" : "alert"}
                className={`break-words text-sm ${result.ok ? "text-success-600" : "text-error-600"}`}
              >
                {result.message}
              </p>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
