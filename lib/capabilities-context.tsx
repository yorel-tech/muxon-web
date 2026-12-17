"use client";

import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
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

export function CapabilitiesProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setCapabilities(null);
      return;
    }
    setIsLoading(true);
    try {
      setCapabilities(await apiGet<Capabilities>("/api/v1/me/capabilities"));
    } catch {
      // Hide guarded controls rather than show actions the API may refuse.
      setCapabilities(null);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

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
