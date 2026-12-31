"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { LoadError } from "@/components/ui/molecules/load-error";
import { LoadingRows } from "@/components/ui/organisms/resource-table";
import { fetchAllPages } from "@/lib/api/networking";
import { shareBlueprint } from "@/lib/api/published-blueprints";
import { describeError } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { BlueprintSharing } from "@/types/published-blueprint";

/** Which tenants can deploy a blueprint of the platform. */
export function SharingEditor({
  id,
  sharing,
  onSaved,
}: {
  id: string;
  sharing: BlueprintSharing;
  onSaved: () => Promise<void>;
}) {
  const [allTenants, setAllTenants] = useState(sharing.allTenants);
  const [tenantIds, setTenantIds] = useState(sharing.tenantIds);
  const [saving, setSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () => fetchAllPages<{ id: string; name: string }>("/api/v1/tenants"),
    []
  );
  const tenants = useLoaded(load);

  const save = async () => {
    setSaving(true);
    setError(null);
    setIsSaved(false);
    try {
      await shareBlueprint(id, { allTenants, tenantIds });
      await onSaved();
      setIsSaved(true);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-console-muted">
        Users of these tenants see the blueprint in their catalog once a version is published.
        Stacks that exist stay when a tenant is taken off.
      </p>
      <Checkbox
        size="sm"
        label="All tenants, also those created later"
        checked={allTenants}
        onChange={(event) => setAllTenants(event.target.checked)}
      />
      {!allTenants &&
        (!tenants.data ? (
          tenants.error ? (
            <LoadError
              what="tenants"
              message={describeError(tenants.error)}
              onRetry={tenants.reload}
            />
          ) : (
            <LoadingRows what="tenants" />
          )
        ) : (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-content-secondary">
              These tenants
            </legend>
            <div className="max-h-80 space-y-1.5 overflow-y-auto rounded-lg border border-panel p-3">
              {tenants.data.length === 0 && (
                <p className="text-sm text-console-muted">There are no tenants yet.</p>
              )}
              {tenants.data.map(({ id: tenantId, name }) => (
                <Checkbox
                  key={tenantId}
                  size="sm"
                  label={name}
                  checked={tenantIds.includes(tenantId)}
                  onChange={(event) =>
                    setTenantIds(
                      event.target.checked
                        ? [...tenantIds, tenantId]
                        : tenantIds.filter((other) => other !== tenantId)
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
        ))}
      {error && (
        <p role="alert" className="text-sm text-error-600">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button onClick={() => void save()} isLoading={saving}>
          Save sharing
        </Button>
        {isSaved && (
          <p role="status" className="text-sm text-content">
            Sharing saved.
          </p>
        )}
      </div>
    </div>
  );
}
