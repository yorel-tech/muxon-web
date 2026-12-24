"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import type { TemporaryRole } from "@/lib/use-temporary-roles";
import { addUsers } from "@/lib/users";

const EXTENSION_MS = 60 * 60 * 1000;

function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <strong role="timer" className="font-semibold tabular-nums">
      {formatCountdown(endsAt - now)}
    </strong>
  );
}

function Bar({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-between gap-4 border-b border-warning-200 bg-warning-50 px-5 text-sm text-warning-700">
      <div className="flex min-w-0 items-center gap-2.5">
        <TriangleAlert size={18} className="shrink-0" aria-hidden />
        <p role="status" className="truncate">
          {children}
        </p>
      </div>
      {action}
    </div>
  );
}

export interface TemporaryAccessBannerProps {
  role: TemporaryRole;
  hasEnded: boolean;
  tenantId: string;
  tenantName: string;
  /** Identity provider ID of the signed-in user. */
  userId?: string;
  onExtended: () => Promise<void>;
  onDismiss: () => void;
}

/** Counts down the last minutes of a temporary role, and says when it has ended. */
export function TemporaryAccessBanner({
  role,
  hasEnded,
  tenantId,
  tenantName,
  userId,
  onExtended,
  onDismiss,
}: TemporaryAccessBannerProps) {
  const [isExtending, setIsExtending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hasEnded) {
    return (
      <Bar
        action={
          <Button variant="secondary" size="sm" className="shrink-0" onClick={onDismiss}>
            Dismiss
          </Button>
        }
      >
        Your {role.roleDescription} access to {tenantName} has ended.
      </Bar>
    );
  }

  const handleExtend = async () => {
    if (!userId) return;
    setIsExtending(true);
    setError(null);
    try {
      const expiresAt = new Date(Date.parse(role.expiresAt) + EXTENSION_MS);
      await addUsers({ type: "tenant", tenantId }, [userId], role.roleName, expiresAt);
      await onExtended();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setIsExtending(false);
    }
  };

  return (
    <Bar
      action={
        role.canExtend && userId ? (
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            onClick={handleExtend}
            isLoading={isExtending}
          >
            Extend by 1 hour
          </Button>
        ) : undefined
      }
    >
      Your {role.roleDescription} access to {tenantName} ends in <Countdown endsAt={role.endsAt} />
      {error && <span className="ml-2 text-error-600">Could not extend it: {error}</span>}
    </Bar>
  );
}
