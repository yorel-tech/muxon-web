"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { CertificateDialog } from "@/components/plugins/CertificateDialog";
import { PluginDetails } from "@/components/plugins/PluginDetails";
import { PluginSettingsDialog } from "@/components/plugins/PluginSettingsDialog";
import { RegisterPluginDialog } from "@/components/plugins/RegisterPluginDialog";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import type { DropdownOption } from "@/components/ui/molecules/dropdown";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { ResourceTable } from "@/components/ui/organisms/resource-table";
import type { Column } from "@/components/ui/organisms/table";
import { useCapabilities } from "@/lib/capabilities-context";
import { UI_MODULES } from "@/lib/plugin-modules";
import {
  checkPlugin,
  deletePlugin,
  disablePlugin,
  fetchPlugins,
  isWorking,
  pluginState,
  pluginTitle,
  resetCertificates,
  type Plugin,
  type PluginCertificate,
} from "@/lib/plugins";
import { useLoaded } from "@/lib/use-loaded";

type Dialog =
  | { kind: "register" }
  | { kind: "details" | "settings" | "disable" | "delete" | "reset"; plugin: Plugin }
  | { kind: "certificate"; plugin: Plugin; certificate: PluginCertificate };

export default function PluginsPage() {
  const plugins = useLoaded(fetchPlugins);
  const queryClient = useQueryClient();
  const { can } = useCapabilities();
  const canManage = can("plugin", "manage");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);

  const refresh = () => {
    // Pages of plugins appear in the navigation, and go, without a reload.
    void queryClient.invalidateQueries({ queryKey: UI_MODULES });
    return plugins.reload();
  };
  // After the dialog has closed itself.
  const openNext = (next: Dialog) => setTimeout(() => setDialog(next));

  const columns: Column<Plugin>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (plugin) => (
        <button
          type="button"
          className="text-left font-medium text-accent-ink hover:underline"
          onClick={() => setDialog({ kind: "details", plugin })}
        >
          {pluginTitle(plugin)}
        </button>
      ),
    },
    { key: "version", header: "Version", cell: (plugin) => plugin.version },
    {
      key: "status",
      header: "State",
      cell: (plugin) => {
        const { label, variant } = pluginState(plugin.status);
        return (
          <div className="max-w-md">
            <Badge variant={variant}>{label}</Badge>
            {plugin.lastError && (
              <p className="mt-1 whitespace-normal break-words text-xs text-error-600">
                {plugin.lastError}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: "lastHealthCheck",
      header: "Last check",
      cell: ({ lastHealthCheck }) =>
        lastHealthCheck ? formatDetailDate(lastHealthCheck.checkedAt) : "Never",
    },
  ];

  const actions = (plugin: Plugin): DropdownOption[] => {
    if (!canManage || plugin.source === "BUILTIN") return [];
    const open = (kind: "settings" | "disable" | "delete" | "reset") => () =>
      setDialog({ kind, plugin });
    return [
      ...(isWorking(plugin)
        ? [
            { label: "Change", onClick: open("settings") },
            {
              label: "Check now",
              onClick: () => void checkPlugin(plugin.id).then(refresh, refresh),
            },
          ]
        : [{ label: "Activate", onClick: open("settings") }]),
      { label: "New certificate", onClick: open("reset") },
      isWorking(plugin)
        ? { label: "Disable", variant: "danger" as const, onClick: open("disable") }
        : { label: "Remove", variant: "danger" as const, onClick: open("delete") },
    ];
  };

  return (
    <div className="min-h-screen bg-app">
      <div className="w-full min-w-0 py-8">
        <ContentPageHeader
          title="Plugins"
          description="Programs that add something to Muxon, such as billing. They can do only what you allow when you activate them."
          actions={
            canManage && (
              <Button leftIcon={<Plus size={16} />} onClick={() => setDialog({ kind: "register" })}>
                Register plugin
              </Button>
            )
          }
        />
        <DataRegion>
          <ResourceTable
            what="plugins"
            loaded={plugins}
            columns={columns}
            filterPlaceholder="Search by name or version"
            emptyMessage="No plugins"
            actions={actions}
            labelOf={(plugin) => `${pluginTitle(plugin)} ${plugin.version}`}
          />
        </DataRegion>
      </div>
      {dialog?.kind === "register" && (
        <RegisterPluginDialog
          onRegistered={(plugin, certificate) => {
            void refresh();
            openNext(
              certificate
                ? { kind: "certificate", plugin, certificate }
                : { kind: "settings", plugin }
            );
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === "certificate" && (
        <CertificateDialog
          name={pluginTitle(dialog.plugin)}
          certificate={dialog.certificate}
          onClose={close}
        />
      )}
      {dialog?.kind === "details" && <PluginDetails plugin={dialog.plugin} onClose={close} />}
      {dialog?.kind === "settings" && (
        <PluginSettingsDialog
          plugin={dialog.plugin}
          onDone={() => void refresh()}
          onClose={() => {
            // A failed activation leaves its reason at the plugin.
            void plugins.reload();
            close();
          }}
        />
      )}
      {dialog?.kind === "disable" && (
        <ActionDialog
          title={`Disable ${pluginTitle(dialog.plugin)}?`}
          submitLabel="Disable"
          danger
          onSubmit={async () => {
            await disablePlugin(dialog.plugin.id);
            void refresh();
          }}
          onClose={close}
        >
          <p className="text-sm text-content-secondary">
            Its pages and its API go away, and Muxon does not ask it about requests any more. Its
            data and the permissions in your roles stay, so you can activate it again.
          </p>
        </ActionDialog>
      )}
      {dialog?.kind === "delete" && (
        <ActionDialog
          title={`Remove ${pluginTitle(dialog.plugin)} ${dialog.plugin.version}?`}
          submitLabel="Remove"
          danger
          onSubmit={async () => {
            await deletePlugin(dialog.plugin.id);
            void refresh();
          }}
          onClose={close}
        >
          <p className="text-sm text-content-secondary">
            Muxon forgets this version. With the last version, the certificate of the plugin stops
            working and its permissions go out of your roles. What the plugin keeps in its own
            database stays there.
          </p>
        </ActionDialog>
      )}
      {dialog?.kind === "reset" && (
        <ActionDialog
          title={`Create a new certificate for ${pluginTitle(dialog.plugin)}?`}
          submitLabel="Create"
          danger
          onSubmit={async () => {
            const certificate = await resetCertificates(dialog.plugin.id);
            openNext({ kind: "certificate", plugin: dialog.plugin, certificate });
          }}
          onClose={close}
        >
          <p className="text-sm text-content-secondary">
            The certificates that the plugin has now stop working at once, and it cannot be reached
            until it has the new one. Do this when its private key may be known to others, or when
            its certificate has ended.
          </p>
        </ActionDialog>
      )}
    </div>
  );
}
