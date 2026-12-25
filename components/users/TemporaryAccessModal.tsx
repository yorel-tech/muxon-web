"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Select } from "@/components/ui/atoms/select";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import { addUsers, fetchRoles, type Role } from "@/lib/users";

const DURATIONS_HOURS = [1, 4, 8, 24];

export interface TemporaryAccessModalProps {
  tenantId: string;
  tenantName: string;
  /** Identity provider ID of the signed-in administrator. */
  userId: string;
  onClose: () => void;
  onGranted: () => void;
}

/** Gives the signed-in system administrator a role in the tenant that ends by itself. */
export function TemporaryAccessModal({
  tenantId,
  tenantName,
  userId,
  onClose,
  onGranted,
}: TemporaryAccessModalProps) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [roleName, setRoleName] = useState("");
  const [hours, setHours] = useState(String(DURATIONS_HOURS[0]));
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setRoles(await fetchRoles({ type: "tenant", tenantId }));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleGrant = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const expiresAt = new Date(Date.now() + Number(hours) * 60 * 60 * 1000);
      await addUsers({ type: "tenant", tenantId }, [userId], roleName, expiresAt);
      onGranted();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to get access");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={isSaving ? () => {} : onClose} title="Get temporary access" size="sm">
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
        </div>
      ) : loadError ? (
        <LoadError what="roles" message={loadError} onRetry={load} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-console-muted">
            As a system administrator you can manage {tenantName} and see its VMs. To open consoles
            or libraries, or to change VMs and networks, take a role here for a limited time. This
            is recorded in the audit log.
          </p>
          <Select
            label="Role"
            fullWidth
            value={roleName}
            onChange={setRoleName}
            placeholder="Choose a role"
            options={roles.map((role) => ({
              value: role.name,
              label: role.description ? `${role.description} (${role.name})` : role.name,
            }))}
          />
          <Select
            label="Ends after"
            fullWidth
            value={hours}
            onChange={setHours}
            options={DURATIONS_HOURS.map((h) => ({
              value: String(h),
              label: h === 1 ? "1 hour" : `${h} hours`,
            }))}
          />
          {saveError && (
            <p role="alert" className="text-sm text-error-600">
              {saveError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleGrant} disabled={isSaving || !roleName}>
              {isSaving ? "Getting access…" : "Get access"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
