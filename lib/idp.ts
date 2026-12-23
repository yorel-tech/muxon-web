import { apiGet } from "@/lib/api";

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
