"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Save,
  User,
  Shield,
  Bell,
  Palette,
  Globe,
  Database,
  Key,
  RefreshCw,
  LogOut,
  Loader2,
  Plus,
  Edit,
  Trash2,
  Eye,
} from "lucide-react";
import { RowActionsTrigger } from "@/components/DynamicContextMenu";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { Input } from "@/components/ui/atoms/input";
import { Label } from "@/components/ui/atoms/label";
import { Switch } from "@/components/ui/atoms/switch";
import { Toast } from "@/components/ui/molecules/toast";
import { Table, Column } from "@/components/ui/organisms/table";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import { Badge } from "@/components/ui/atoms/badge";
import { Dropdown, DropdownOption } from "@/components/ui/molecules/dropdown";
import { LoadError } from "@/components/ui/molecules/load-error";
import { apiPost, apiPut, apiDelete } from "@/lib/api";
import { fetchConfiguredIdp, type IdpServer } from "@/lib/idp";
import {
  changedSettings,
  fetchSystemSettings,
  saveSystemSettings,
  type SettingsSection,
  type SystemSettings,
} from "@/lib/system-settings";
import { useProductInfo } from "@/lib/product-info-context";
import { MUXON_UI_THEME_KEY } from "@/lib/edition-theme";

const LOCALES = [
  { value: "en-US", label: "English" },
  { value: "es-ES", label: "Español" },
  { value: "fr-FR", label: "Français" },
  { value: "de-DE", label: "Deutsch" },
];

const TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Asia/Kolkata",
].map((value) => ({ value, label: value.replace("_", " ") }));

/** Keeps the saved value selectable even when it is not one of the usual choices. */
function withCurrent(options: { value: string; label: string }[], current?: string) {
  if (!current || options.some((o) => o.value === current)) return options;
  return [{ value: current, label: current }, ...options];
}

function toNumber(value: string): number | undefined {
  return value === "" ? undefined : Number(value);
}

export default function SystemSettingsPage() {
  const { isEnterprise, loading: productInfoLoading } = useProductInfo();
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState<"success" | "error">("success");
  const [activeTab, setActiveTab] = useState<
    "general" | "security" | "notifications" | "appearance" | "idp"
  >("general");

  // IDP Settings State
  const [idpServers, setIdpServers] = useState<IdpServer[]>([]);
  const [isIdpLoading, setIsIdpLoading] = useState(true);
  const [idpError, setIdpError] = useState<string | null>(null);

  const [saved, setSaved] = useState<SystemSettings | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  /** Kept in this browser, not in the system settings. */
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    loadSettings();
    fetchIdpSettings();
  }, []);

  useEffect(() => {
    if (productInfoLoading) return;
    if (!isEnterprise) {
      setTheme("light");
      return;
    }
    const pref = localStorage.getItem(MUXON_UI_THEME_KEY);
    if (pref === "dark" || pref === "light") {
      setTheme(pref);
    }
  }, [isEnterprise, productInfoLoading]);

  const fetchIdpSettings = async () => {
    setIsIdpLoading(true);
    setIdpError(null);
    try {
      const idp = await fetchConfiguredIdp();
      setIdpServers(idp ? [idp] : []);
    } catch (error) {
      console.error("Error fetching IDP settings:", error);
      setIdpServers([]);
      setIdpError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsIdpLoading(false);
    }
  };

  const loadSettings = async () => {
    setLoadError(null);
    try {
      const data = await fetchSystemSettings();
      setSaved(data);
      setSettings(data);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    }
  };

  const changes = saved && settings ? changedSettings(saved, settings) : {};
  const hasChanges = Object.keys(changes).length > 0;

  const update = <S extends SettingsSection>(section: S, patch: Partial<SystemSettings[S]>) =>
    setSettings((s) => s && { ...s, [section]: { ...s[section], ...patch } });

  const notify = (message: string, variant: "success" | "error") => {
    setToastMessage(message);
    setToastVariant(variant);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const data = await saveSystemSettings(changes);
      setSaved(data);
      setSettings(data);
      notify("Settings saved successfully", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Failed to save settings", "error");
    } finally {
      setIsSaving(false);
    }
  };

  // IDP Handlers
  const handleViewIdpDetails = (idp: IdpServer) => {
    console.log("View details for:", idp.id);
  };

  const handleEditIdp = (idp: IdpServer) => {
    console.log("Edit IDP:", idp.id);
  };

  const handleSyncIdp = async (idp: IdpServer) => {
    try {
      await apiPost(`/api/v1/idps/${idp.id}/sync`, {});
      await fetchIdpSettings();
    } catch (error) {
      console.error("Error syncing IDP:", error);
      alert("Failed to sync IDP.");
    }
  };

  const handleDisableIdp = async (idp: IdpServer) => {
    try {
      await apiPut(`/api/v1/idps/${idp.id}`, { enabled: false });
      await fetchIdpSettings();
    } catch (error) {
      console.error("Error disabling IDP:", error);
      alert("Failed to disable IDP.");
    }
  };

  const handleDeleteIdp = async (idp: IdpServer) => {
    if (window.confirm(`Are you sure you want to delete IDP "${idp.name}"?`)) {
      try {
        await apiDelete(`/api/v1/idps/${idp.id}`);
        await fetchIdpSettings();
      } catch (error) {
        console.error("Error deleting IDP:", error);
        alert("Failed to delete IDP.");
      }
    }
  };

  const getIdpContextMenuOptions = (idp: IdpServer): DropdownOption[] => [
    {
      label: "View Details",
      icon: <Eye size={14} />,
      onClick: () => handleViewIdpDetails(idp),
    },
    {
      label: "Edit",
      icon: <Edit size={14} />,
      onClick: () => handleEditIdp(idp),
    },
    {
      label: "Sync",
      icon: <RefreshCw size={14} />,
      onClick: () => handleSyncIdp(idp),
    },
    {
      label: "Disable",
      icon: <Trash2 size={14} />,
      variant: "warning",
      onClick: () => handleDisableIdp(idp),
    },
    {
      label: "Delete",
      icon: <Trash2 size={14} />,
      variant: "danger",
      onClick: () => handleDeleteIdp(idp),
    },
  ];

  const idpColumns: Column<IdpServer>[] = [
    {
      key: "actions",
      header: "",
      cell: (row: IdpServer) => (
        <div className="flex justify-start" onClick={(e) => e.stopPropagation()}>
          <Dropdown
            trigger={<RowActionsTrigger title="Actions" />}
            options={getIdpContextMenuOptions(row)}
            position="right"
            usePortal={true}
          />
        </div>
      ),
      sortable: false,
    },
    {
      key: "name",
      header: "Name",
      cell: (row: IdpServer) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-gray-900 dark:text-gray-100">{row.name}</span>
        </div>
      ),
      sortable: true,
    },
    {
      key: "protocol",
      header: "Protocol",
      cell: (row: IdpServer) => <Badge variant="default">{row.protocol || "N/A"}</Badge>,
      sortable: true,
    },
    {
      key: "enabled",
      header: "Status",
      cell: (row: IdpServer) => (
        <Badge variant={row.enabled ? "success" : "default"}>
          {row.enabled ? "Enabled" : "Disabled"}
        </Badge>
      ),
      sortable: true,
    },
  ];

  const tabs = [
    { id: "general", label: "General", icon: <Globe size={18} /> },
    { id: "security", label: "Security", icon: <Shield size={18} /> },
    { id: "notifications", label: "Notifications", icon: <Bell size={18} /> },
    { id: "appearance", label: "Appearance", icon: <Palette size={18} /> },
    { id: "idp", label: "Identity Providers", icon: <Shield size={18} /> },
  ];

  return (
    <div className="w-full min-w-0 py-8">
      <ContentPageHeader
        title="System Settings"
        description="Configure platform-wide settings and preferences"
        actions={
          <Button
            onClick={handleSave}
            disabled={!hasChanges || isSaving}
            leftIcon={<Save size={16} />}
          >
            {isSaving ? "Saving…" : "Save Changes"}
          </Button>
        }
      />

      {/* Tabs */}
      <div className="border-b border-gray-200 mb-6">
        <nav className="flex space-x-8">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`pb-4 border-b-2 font-medium text-sm transition-colors ${
                activeTab === tab.id
                  ? "border-primary-500 text-primary-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              <span className="flex items-center gap-2">
                {tab.icon}
                {tab.label}
              </span>
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.3 }}
      >
        {activeTab !== "idp" &&
          !settings &&
          (loadError ? (
            <LoadError what="system settings" message={loadError} onRetry={loadSettings} />
          ) : (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
            </div>
          ))}

        {activeTab === "general" && settings && (
          <Card>
            <CardHeader>General Settings</CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <Label htmlFor="siteName">Site Name</Label>
                  <Input
                    id="siteName"
                    value={settings.general.name ?? ""}
                    onChange={(e) => update("general", { name: e.target.value })}
                    placeholder="Enter site name"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <Label htmlFor="language">Language</Label>
                  <select
                    id="language"
                    value={settings.general.defaultLocale ?? ""}
                    onChange={(e) => update("general", { defaultLocale: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {withCurrent(LOCALES, settings.general.defaultLocale).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="timezone">Timezone</Label>
                  <select
                    id="timezone"
                    value={settings.general.defaultTimezone ?? ""}
                    onChange={(e) => update("general", { defaultTimezone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    {withCurrent(TIMEZONES, settings.general.defaultTimezone).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === "security" && settings && (
          <Card>
            <CardHeader>Security Settings</CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h3 className="font-medium text-gray-900">Session Timeout</h3>
                    <p className="text-sm text-gray-600">Auto-logout after inactivity (minutes)</p>
                  </div>
                  <Input
                    type="number"
                    value={settings.security.sessionTimeoutMinutes ?? ""}
                    onChange={(e) =>
                      update("security", { sessionTimeoutMinutes: toNumber(e.target.value) })
                    }
                    className="w-24"
                  />
                </div>
              </div>

              <div>
                <h3 className="font-medium text-gray-900 mb-4">Password Policy</h3>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">Minimum Length</span>
                    <Input
                      type="number"
                      value={settings.security.passwordMinLength ?? ""}
                      onChange={(e) =>
                        update("security", { passwordMinLength: toNumber(e.target.value) })
                      }
                      className="w-24"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">Require Uppercase</span>
                    <Switch
                      checked={settings.security.passwordRequireUppercase ?? false}
                      onChange={(checked) =>
                        update("security", { passwordRequireUppercase: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">Require Lowercase</span>
                    <Switch
                      checked={settings.security.passwordRequireLowercase ?? false}
                      onChange={(checked) =>
                        update("security", { passwordRequireLowercase: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">Require Numbers</span>
                    <Switch
                      checked={settings.security.passwordRequireDigit ?? false}
                      onChange={(checked) => update("security", { passwordRequireDigit: checked })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">Require Special Characters</span>
                    <Switch
                      checked={settings.security.passwordRequireSymbol ?? false}
                      onChange={(checked) => update("security", { passwordRequireSymbol: checked })}
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === "notifications" && settings && (
          <Card>
            <CardHeader>Notification Settings</CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-6">
                <div className="p-4 bg-gray-50 rounded-lg">
                  <h3 className="font-medium text-gray-900 mb-4 flex items-center gap-2">
                    <Bell size={20} />
                    Email Notifications
                  </h3>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-700">Enable Email</span>
                      <Switch
                        checked={settings.notifications.smtpEnabled ?? false}
                        onChange={(checked) => update("notifications", { smtpEnabled: checked })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="emailSmtpHost">SMTP Host</Label>
                      <Input
                        id="emailSmtpHost"
                        value={settings.notifications.smtpHost ?? ""}
                        onChange={(e) => update("notifications", { smtpHost: e.target.value })}
                        placeholder="smtp.example.com"
                      />
                    </div>
                    <div>
                      <Label htmlFor="emailSmtpPort">SMTP Port</Label>
                      <Input
                        id="emailSmtpPort"
                        type="number"
                        value={settings.notifications.smtpPort ?? ""}
                        onChange={(e) =>
                          update("notifications", { smtpPort: toNumber(e.target.value) })
                        }
                        placeholder="587"
                      />
                    </div>
                    <div>
                      <Label htmlFor="emailSmtpUser">SMTP User</Label>
                      <Input
                        id="emailSmtpUser"
                        value={settings.notifications.smtpUsername ?? ""}
                        onChange={(e) => update("notifications", { smtpUsername: e.target.value })}
                        placeholder="notifications@example.com"
                      />
                    </div>
                    <div>
                      <Label htmlFor="emailSmtpFrom">From Address</Label>
                      <Input
                        id="emailSmtpFrom"
                        type="email"
                        value={settings.notifications.smtpFromEmail ?? ""}
                        onChange={(e) => update("notifications", { smtpFromEmail: e.target.value })}
                        placeholder="noreply@example.com"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-gray-50 rounded-lg">
                  <h3 className="font-medium text-gray-900 mb-4 flex items-center gap-2">
                    <RefreshCw size={20} />
                    Slack Integration
                  </h3>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-700">Enable Slack</span>
                      <Switch
                        checked={settings.notifications.webhookEnabled ?? false}
                        onChange={(checked) => update("notifications", { webhookEnabled: checked })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="slackWebhook">Webhook URL</Label>
                      <Input
                        id="slackWebhook"
                        value={settings.notifications.slackWebhookUrl ?? ""}
                        onChange={(e) =>
                          update("notifications", { slackWebhookUrl: e.target.value })
                        }
                        placeholder="https://hooks.slack.com/services/..."
                      />
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === "appearance" && settings && (
          <Card>
            <CardHeader>Appearance Settings</CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="flex flex-col gap-3 p-4 bg-app rounded-lg border border-border sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-medium text-[color:var(--text-primary)]">Theme</h3>
                    <p className="text-sm text-[color:var(--text-secondary)]">
                      {isEnterprise
                        ? "Choose light or dark (Enterprise)."
                        : "Core edition uses the light theme only. Dark mode is available in Enterprise."}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTheme("light");
                        if (isEnterprise && typeof document !== "undefined") {
                          localStorage.setItem(MUXON_UI_THEME_KEY, "light");
                          document.documentElement.classList.remove("dark");
                        }
                      }}
                      className={`px-4 py-2 rounded-md border-2 transition-colors ${
                        theme === "light"
                          ? "border-primary-500 bg-primary-500 text-white"
                          : "border-gray-300 hover:border-gray-400 text-[color:var(--text-primary)]"
                      }`}
                    >
                      Light
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isEnterprise) return;
                        setTheme("dark");
                        if (typeof document !== "undefined") {
                          localStorage.setItem(MUXON_UI_THEME_KEY, "dark");
                          document.documentElement.classList.add("dark");
                        }
                      }}
                      disabled={!isEnterprise}
                      title={!isEnterprise ? "Dark theme requires Enterprise edition" : undefined}
                      className={`px-4 py-2 rounded-md border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        theme === "dark"
                          ? "border-primary-500 bg-primary-500 text-white"
                          : "border-gray-300 hover:border-gray-400 text-[color:var(--text-primary)]"
                      }`}
                    >
                      Dark
                    </button>
                  </div>
                </div>

                <div>
                  <Label htmlFor="primaryColor">Primary Color</Label>
                  <div className="flex items-center gap-4">
                    <Input
                      id="primaryColor"
                      type="color"
                      value={settings.appearance.primaryColor ?? "#000000"}
                      onChange={(e) => update("appearance", { primaryColor: e.target.value })}
                      className="w-16 h-10"
                      placeholder="#3b82f6"
                    />
                    <div className="w-16 h-10 rounded border border-gray-300 flex items-center justify-center">
                      <div
                        className="w-8 h-8 rounded"
                        style={{ backgroundColor: settings.appearance.primaryColor }}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <Label htmlFor="secondaryColor">Secondary Color</Label>
                  <div className="flex items-center gap-4">
                    <Input
                      id="secondaryColor"
                      type="color"
                      value={settings.appearance.secondaryColor ?? "#000000"}
                      onChange={(e) => update("appearance", { secondaryColor: e.target.value })}
                      className="w-16 h-10"
                      placeholder="#8b5cf6"
                    />
                    <div className="w-16 h-10 rounded border border-gray-300 flex items-center justify-center">
                      <div
                        className="w-8 h-8 rounded"
                        style={{ backgroundColor: settings.appearance.secondaryColor }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === "idp" && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">Identity Providers</h2>
                  <p className="text-sm text-gray-600 mt-1">
                    Manage your identity providers for user authentication
                  </p>
                </div>
                <button className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover">
                  <Plus size={18} />
                  <span>Add Provider</span>
                </button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {isIdpLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
                </div>
              ) : idpError ? (
                <LoadError
                  what="identity providers"
                  message={idpError}
                  onRetry={fetchIdpSettings}
                />
              ) : (
                <Table
                  columns={idpColumns}
                  data={idpServers}
                  emptyMessage="No IDP servers configured"
                  onRowClick={(row) => handleViewIdpDetails(row)}
                  overflowVisibleColumnKeys={["actions"]}
                />
              )}
            </CardContent>
          </Card>
        )}
      </motion.div>

      {/* Toast Notification */}
      {showToast && (
        <Toast
          isOpen={showToast}
          message={toastMessage}
          variant={toastVariant}
          onClose={() => setShowToast(false)}
        />
      )}
    </div>
  );
}
