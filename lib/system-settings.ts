import { apiGet, apiPut } from "@/lib/api";

/** The editable parts of `/api/v1/system-settings`. */
export interface SystemSettings {
  general: { name?: string; defaultTimezone?: string; defaultLocale?: string };
  security: {
    sessionTimeoutMinutes?: number;
    passwordMinLength?: number;
    passwordRequireUppercase?: boolean;
    passwordRequireLowercase?: boolean;
    passwordRequireDigit?: boolean;
    passwordRequireSymbol?: boolean;
  };
  notifications: {
    smtpEnabled?: boolean;
    smtpHost?: string;
    smtpPort?: number;
    smtpUsername?: string;
    smtpFromEmail?: string;
    webhookEnabled?: boolean;
    slackWebhookUrl?: string;
  };
  appearance: { primaryColor?: string; secondaryColor?: string };
}

export type SettingsSection = keyof SystemSettings;

const SECTIONS: SettingsSection[] = ["general", "security", "notifications", "appearance"];

function withAllSections(data: Partial<SystemSettings> | undefined): SystemSettings {
  return {
    general: data?.general ?? {},
    security: data?.security ?? {},
    notifications: data?.notifications ?? {},
    appearance: data?.appearance ?? {},
  };
}

export async function fetchSystemSettings(): Promise<SystemSettings> {
  return withAllSections(await apiGet<Partial<SystemSettings>>("/api/v1/system-settings"));
}

/**
 * Sections that differ from the saved settings, each sent whole. The API fills fields missing from
 * a section with schema defaults, so sending single fields would reset the others.
 */
export function changedSettings(
  saved: SystemSettings,
  edited: SystemSettings
): Partial<SystemSettings> {
  const changes = SECTIONS.filter((section) => {
    const before = saved[section] as Record<string, unknown>;
    return Object.entries(edited[section]).some(([key, value]) => value !== before[key]);
  });
  return Object.fromEntries(changes.map((section) => [section, edited[section]]));
}

export async function saveSystemSettings(
  changes: Partial<SystemSettings>
): Promise<SystemSettings> {
  return withAllSections(await apiPut<Partial<SystemSettings>>("/api/v1/system-settings", changes));
}
