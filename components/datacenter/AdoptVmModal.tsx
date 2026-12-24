"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import { LoadError } from "@/components/ui/molecules/load-error";
import { Modal } from "@/components/ui/molecules/modal";
import {
  adoptVm,
  fetchTenantAccess,
  fetchTenantOptions,
  type TenantAccess,
  type TenantOption,
  type UnmanagedVm,
} from "@/lib/api/vm-adoption";

const MAX_NAME_LENGTH = 63;

export interface AdoptVmModalProps {
  datacenterId: string;
  vm: UnmanagedVm;
  onClose: () => void;
  onAdopted: () => void;
}

/** Gives a tenant a VM that already exists on the hypervisor. */
export function AdoptVmModal({ datacenterId, vm, onClose, onAdopted }: AdoptVmModalProps) {
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tenantId, setTenantId] = useState("");
  const [access, setAccess] = useState<TenantAccess | null>(null);
  const [isCheckingAccess, setIsCheckingAccess] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [name, setName] = useState(vm.name.slice(0, MAX_NAME_LENGTH));
  const [storageClass, setStorageClass] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setTenants(await fetchTenantOptions());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setAccess(null);
    setAccessError(null);
    setStorageClass("");
    setSaveError(null);
    if (!tenantId) return;
    let cancelled = false;
    setIsCheckingAccess(true);
    fetchTenantAccess(tenantId, datacenterId)
      .then((found) => {
        if (cancelled) return;
        setAccess(found);
        if (!found) {
          setAccessError(
            "This tenant has no access to this datacenter. Give it access on the tenant's page first."
          );
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setAccessError(error instanceof Error ? error.message : "Couldn't check the tenant");
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingAccess(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId, datacenterId]);

  const handleAdopt = async () => {
    if (!access) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await adoptVm(datacenterId, {
        externalId: vm.externalId,
        tenantDatacenterGrantId: access.grantId,
        name: name.trim(),
        ...(storageClass && { storageClass }),
      });
      onAdopted();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to adopt the VM");
    } finally {
      setIsSaving(false);
    }
  };

  const trimmedName = name.trim();
  const canAdopt =
    access !== null &&
    trimmedName.length > 0 &&
    trimmedName.length <= MAX_NAME_LENGTH &&
    (!access.storageClassRequired || storageClass !== "");

  return (
    <Modal
      isOpen
      onClose={isSaving ? () => {} : onClose}
      title={`Adopt ${vm.name} (${vm.externalId})`}
    >
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-console-muted" />
        </div>
      ) : loadError ? (
        <LoadError what="tenants" message={loadError} onRetry={load} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-console-muted">
            Muxon starts to manage this VM. Nothing changes on Proxmox and the VM keeps running.
          </p>
          <Select
            label="Tenant"
            fullWidth
            value={tenantId}
            onChange={setTenantId}
            disabled={isSaving}
            placeholder={tenants.length === 0 ? "No tenants yet" : "Choose a tenant"}
            helperText="The VM counts against this tenant's limits."
            options={tenants.map((tenant) => ({
              value: tenant.id,
              label: tenant.displayName || tenant.name,
            }))}
          />
          {isCheckingAccess && (
            <p className="flex items-center gap-2 text-sm text-console-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking the tenant&apos;s access
            </p>
          )}
          {accessError && (
            <p role="alert" className="text-sm text-error-600">
              {accessError}
            </p>
          )}
          <Input
            label="Name in Muxon"
            fullWidth
            value={name}
            disabled={isSaving}
            onChange={(event) => setName(event.target.value)}
            error={
              trimmedName.length > MAX_NAME_LENGTH
                ? `Use at most ${MAX_NAME_LENGTH} characters`
                : undefined
            }
            helperText="The name on Proxmox does not change."
          />
          {access && (access.storageClassRequired || access.storageClasses.length > 0) && (
            <Select
              label={access.storageClassRequired ? "Storage class" : "Storage class (optional)"}
              fullWidth
              value={storageClass}
              onChange={setStorageClass}
              disabled={isSaving}
              placeholder={access.storageClassRequired ? "Choose a storage class" : ""}
              helperText="The class that the VM's disks count toward. The disks do not move."
              options={[
                ...(access.storageClassRequired ? [] : [{ value: "", label: "None" }]),
                ...access.storageClasses.map((value) => ({ value, label: value })),
              ]}
            />
          )}
          <div className="flex gap-3 rounded-lg bg-warning-100 p-3 text-sm text-warning-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p>
              The tenant can then stop, change and delete this VM. Deleting it in Muxon also deletes
              the VM and its disks on Proxmox. Do not adopt the VM that Muxon itself runs on.
            </p>
          </div>
          {saveError && (
            <p role="alert" className="text-sm text-error-600">
              {saveError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button onClick={handleAdopt} isLoading={isSaving} disabled={!canAdopt || isSaving}>
              Adopt VM
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
