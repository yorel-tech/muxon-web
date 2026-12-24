"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

/** How long before the end of a role the console starts to warn. */
const WARNING_MS = 10 * 60 * 1000;
/** Browsers fire a timer at once when its delay is too long, so long waits are cut up. */
const MAX_TIMER_MS = 60 * 60 * 1000;

/** A role of the signed-in user in the open tenant that ends by itself. */
export interface TemporaryRole {
  roleName: string;
  roleDescription: string;
  expiresAt: string;
  canExtend: boolean;
  /** The end on this computer's clock, which may differ from the server's. */
  endsAt: number;
}

type TemporaryRoleResponse = Omit<TemporaryRole, "endsAt"> & { secondsLeft: number };

interface TemporaryRoles {
  /** Roles that still count, the first to end first. */
  active: TemporaryRole[];
  /** The role to warn about, once it has ten minutes or less left. */
  ending: TemporaryRole | null;
  /** A role that ended while the console was open. */
  ended: TemporaryRole | null;
  reload: () => Promise<void>;
  dismissEnded: () => void;
}

export function useTemporaryRoles(tenantId: string | undefined): TemporaryRoles {
  const [roles, setRoles] = useState<TemporaryRole[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      if (!tenantId) return;
      let items: TemporaryRoleResponse[];
      try {
        const query = encodeURIComponent(tenantId);
        const data = await apiGet<{ items: TemporaryRoleResponse[] }>(
          `/api/v1/me/temporary-roles?tenantId=${query}`
        );
        items = data.items;
      } catch {
        // Keep what is known. The API ends the role on time whatever the console shows.
        return;
      }
      if (!isCurrent()) return;
      const loadedAt = Date.now();
      const next = items.map(({ secondsLeft, ...role }) => ({
        ...role,
        endsAt: loadedAt + secondsLeft * 1000,
      }));
      setNow(loadedAt);
      setRoles((previous) => [
        ...next,
        ...previous.filter(
          (role) => role.endsAt <= loadedAt && !next.some((n) => n.roleName === role.roleName)
        ),
      ]);
    },
    [tenantId]
  );

  useEffect(() => {
    let current = true;
    const refresh = () => void load(() => current);
    setRoles([]);
    refresh();
    // Access may have been taken, extended or removed in another tab.
    window.addEventListener("focus", refresh);
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  useEffect(() => {
    const changes = roles
      .flatMap((role) => [role.endsAt - WARNING_MS, role.endsAt])
      .filter((time) => time > now);
    if (changes.length === 0) return;
    const delay = Math.max(0, Math.min(...changes) - Date.now());
    const timer = setTimeout(() => setNow(Date.now()), Math.min(delay, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [roles, now]);

  const active = roles.filter((role) => role.endsAt > now);
  return {
    active,
    ending: active.find((role) => role.endsAt - now <= WARNING_MS) ?? null,
    ended: roles.find((role) => role.endsAt <= now) ?? null,
    reload: load,
    dismissEnded: () => setRoles((all) => all.filter((role) => role.endsAt > Date.now())),
  };
}
