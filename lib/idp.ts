import { apiGet, apiPut } from "@/lib/api";

export interface IdpServer {
  id: string;
  name: string;
  protocol?: string;
  enabled: boolean;
  isSystem: boolean;
}

/** ID of the single system identity provider that the backend seeds. */
export const DEFAULT_IDP_ID = "62083d54-cb8c-521f-9374-65e9f21c8991";

/** The configured system identity provider, or null when none is set up. Throws on API failure. */
export async function fetchConfiguredIdp(): Promise<IdpServer | null> {
  const idp = await apiGet<{ name?: string; type?: string; enabled?: boolean }>(
    "/api/v1/system-settings/idp"
  );
  if (!idp?.name) return null;
  return {
    id: DEFAULT_IDP_ID,
    name: idp.name,
    protocol: idp.type || "OIDC",
    enabled: idp.enabled ?? false,
    isSystem: true,
  };
}

/** What the backend sends instead of the client secret. Sending it back keeps the stored secret. */
const MASKED_SECRET = "*****";

export interface IdpSettings {
  enabled?: boolean;
  type?: string;
  name?: string;
  issuerUrl?: string;
  clientId?: string;
  clientSecret?: string;
  scopes?: string;
  autoProvisionUsers?: boolean;
  jwksUri?: string;
  userinfoEndpoint?: string;
}

export function fetchIdpSettings(): Promise<IdpSettings> {
  return apiGet<IdpSettings>("/api/v1/system-settings/idp");
}

/** Saves the whole record, because the API resets `enabled` and `name` when they are left out. */
export async function saveIdpSettings(settings: IdpSettings): Promise<void> {
  await apiPut("/api/v1/system-settings/idp", {
    ...settings,
    clientSecret: settings.clientSecret || MASKED_SECRET,
  });
}
