"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Banner } from "@/components/ui/molecules/banner";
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
      <Banner
        action={
          <Button variant="secondary" size="sm" className="shrink-0" onClick={onDismiss}>
            Dismiss
          </Button>
        }
      >
        Your {role.roleDescription} access to {tenantName} has ended.
      </Banner>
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
    <Banner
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
    </Banner>
  );
}
