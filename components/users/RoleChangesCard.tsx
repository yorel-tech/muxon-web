"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/atoms/card";
import { LoadError } from "@/components/ui/molecules/load-error";
import { apiGet } from "@/lib/api";

const RECENT_CHANGE_COUNT = 5;

interface RoleChange {
  id: string;
  change: "create" | "update" | "delete";
  changedAt: string;
  actorName: string | null;
  subjectName: string | null;
  ownRole: boolean;
  roleDescription: string | null;
  previousRoleDescription: string | null;
  expiresAt: string | null;
  previousExpiresAt: string | null;
}

function describeChange(c: RoleChange): string {
  const actor = c.actorName ?? "A deleted user";
  const subject = c.subjectName ?? "a deleted user";
  const role = c.roleDescription ?? "a role";
  const until = c.expiresAt ? ` until ${formatDetailDate(c.expiresAt)}` : "";
  const given = c.ownRole
    ? `${actor} took ${role} access${until}`
    : `${actor} gave ${subject} ${role} access${until}`;
  const owner = c.ownRole ? "their own" : `${subject}'s`;

  if (c.change === "create") return given;
  if (c.change === "delete") return `${actor} removed ${owner} ${role} access`;
  if (c.previousRoleDescription !== c.roleDescription) {
    return `${actor} changed ${owner} access from ${c.previousRoleDescription} to ${role}${until}`;
  }
  // Giving an expired role again updates the old entry.
  if (c.previousExpiresAt && Date.parse(c.previousExpiresAt) <= Date.parse(c.changedAt)) {
    return given;
  }
  if (!c.expiresAt) return `${actor} removed the end date of ${owner} ${role} access`;
  const isLater = c.previousExpiresAt && Date.parse(c.expiresAt) > Date.parse(c.previousExpiresAt);
  return `${actor} ${isLater ? "extended" : "limited"} ${owner} ${role} access${until}`;
}

/** Who was given, or took, a role in the tenant. Shown to users who may see the tenant's users. */
export function RoleChangesCard({ tenantId }: { tenantId: string }) {
  const [changes, setChanges] = useState<RoleChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiGet<{ items: RoleChange[] }>(
        `/api/v1/tenants/${tenantId}/role-changes?size=${RECENT_CHANGE_COUNT}`
      );
      setChanges(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-content">Access Changes</h2>
          <Link
            href="/tenant/users"
            className="text-sm font-medium text-accent-ink hover:underline"
          >
            View users
          </Link>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {error ? (
          <LoadError what="access changes" message={error} onRetry={load} />
        ) : !changes ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
          </div>
        ) : changes.length === 0 ? (
          <p className="py-8 text-center text-sm text-console-muted">No access changes yet</p>
        ) : (
          <ul className="divide-y divide-[var(--data-separator)]">
            {changes.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-content">
                  {describeChange(c)}
                  {c.expiresAt && c.change !== "delete" && <Badge variant="info">Temporary</Badge>}
                </span>
                <span className="shrink-0 tabular-nums text-console-muted">
                  {formatDetailDate(c.changedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
