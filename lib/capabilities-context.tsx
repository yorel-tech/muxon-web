"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

/**
 * Capability buckets from GET /api/v1/me/capabilities, e.g. `vm.create` or `network.editContents`.
 * They decide which controls the console shows; the API enforces permissions regardless.
 */
export type Capabilities = Record<string, Record<string, boolean>>;

interface CapabilitiesContextType {
  capabilities: Capabilities | null;
  isLoading: boolean;
  /** True only when the bucket grants the flag. Unknown, loading or failed means false. */
  can: (bucket: string, flag: string) => boolean;
  refresh: () => Promise<void>;
}

const CapabilitiesContext = createContext<CapabilitiesContextType | undefined>(undefined);

/**
 * Without a tenant, the capabilities of all the user's roles together. With one, only what the user
 * can do in that tenant, which can be less for a system administrator.
 */
export function CapabilitiesProvider({
  tenantId,
  children,
}: {
  tenantId?: string;
  children: ReactNode;
}) {
  const { isAuthenticated } = useAuth();
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    if (!isAuthenticated) {
      setCapabilities(null);
      return;
    }
    setIsLoading(true);
    // Do not show the controls of the previous tenant while the next one loads.
    setCapabilities(null);
    let next: Capabilities | null = null;
    try {
      const query = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
      next = await apiGet<Capabilities>(`/api/v1/me/capabilities${query}`);
    } catch {
      // Hide guarded controls rather than show actions the API may refuse.
    }
    if (request === latestRequest.current) {
      setCapabilities(next);
      setIsLoading(false);
    }
  }, [isAuthenticated, tenantId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const can = useCallback(
    (bucket: string, flag: string) => capabilities?.[bucket]?.[flag] === true,
    [capabilities]
  );

  return (
    <CapabilitiesContext.Provider value={{ capabilities, isLoading, can, refresh }}>
      {children}
    </CapabilitiesContext.Provider>
  );
}

export function useCapabilities(): CapabilitiesContextType {
  const ctx = useContext(CapabilitiesContext);
  if (!ctx) {
    throw new Error("useCapabilities must be used inside CapabilitiesProvider");
  }
  return ctx;
}
