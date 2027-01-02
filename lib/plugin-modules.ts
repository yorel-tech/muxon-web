import { useQuery } from "@tanstack/react-query";
import { apiGet, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { describeError } from "@/lib/networking";
import { saveFile } from "@/lib/save-file";
import type { PageContext, PageRequest, PageTenant } from "@/packages/plugin-ui";

export type Portal = "system" | "tenant";
export type ModulePlace = "system-navigation" | "tenant-navigation" | "tenant-tab";

/** A page or tab of a plugin that the user may see. */
export interface UiModule {
  plugin: string;
  pluginName: string;
  id: string;
  displayName: string;
  moduleUrl: string;
  /** Null when it shows resources of `targetKinds` instead. */
  place: ModulePlace | null;
  group: string | null;
  targetKinds: string[];
  /** Permissions of the plugin that the user has here. */
  permissions: string[];
}

export const UI_MODULES = ["ui-modules"];

export async function fetchUiModules(portal: Portal, tenantId: string | null): Promise<UiModule[]> {
  const query = portal === "tenant" ? `?tenantId=${encodeURIComponent(tenantId ?? "")}` : "";
  return (await apiGet<{ modules: UiModule[] }>(`/api/v1/ui/extensions${query}`)).modules;
}

/** The pages of plugins in a portal. Those of the tenant portal depend on the open tenant. */
export function useUiModules(portal: Portal, tenantId: string | null) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [...UI_MODULES, portal, portal === "tenant" ? tenantId : null],
    queryFn: () => fetchUiModules(portal, tenantId),
    enabled: isAuthenticated && (portal === "system" || tenantId !== null),
    retry: false,
  });
}

export function modulePath(portal: Portal, { plugin, id }: Pick<UiModule, "plugin" | "id">) {
  return `/${portal}/plugins/${encodeURIComponent(plugin)}/${encodeURIComponent(id)}`;
}

/** Where the API of a plugin is for this page: that of the tenant portal is about one tenant. */
export function pluginApiBase(plugin: string, place: UiModule["place"], tenantId?: string) {
  return place === "tenant-navigation"
    ? `/api/v1/tenants/${encodeURIComponent(tenantId ?? "")}/plugins/${plugin}`
    : `/api/v1/plugins/${plugin}`;
}

export interface PageHost {
  tenant: PageTenant | null;
  navigate: PageContext["navigate"];
  notify: PageContext["notify"];
}

/** What a page of a plugin gets from the console. */
export function pageContext(module: UiModule, host: PageHost): PageContext {
  const base = pluginApiBase(module.plugin, module.place, host.tenant?.id);
  const call = async <T>(
    path: string,
    { method = "GET", body, query }: PageRequest = {},
    asFile = false
  ) => {
    const values = Object.entries(query ?? {}).filter(([, value]) => value != null);
    const search = new URLSearchParams(values.map(([key, value]) => [key, String(value)]));
    try {
      return await apiRequest<T>(`${base}${path}${values.length > 0 ? `?${search}` : ""}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        asFile,
      });
    } catch (error) {
      // Pages show this text, so it is without the status. The rest stays for those that need it.
      throw Object.assign(new Error(describeError(error)), {
        status: (error as { status?: number }).status,
        code: (error as { code?: string | null }).code,
      });
    }
  };
  return {
    language: document.documentElement.lang || "en",
    get theme() {
      return document.documentElement.classList.contains("dark") ? "dark" : "light";
    },
    tenant: host.tenant,
    permissions: module.permissions,
    api: (path, request) => call(path, request),
    download: async (path, fileName, request) =>
      saveFile(await call(path, request, true), fileName),
    navigate: host.navigate,
    notify: host.notify,
  };
}
