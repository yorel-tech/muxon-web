"use client";

import { useCallback } from "react";
import { SelectField } from "@/components/ui/molecules/form-fields";
import { storageApi } from "@/lib/api/storage";
import { defaultClassOptions, localStorages } from "@/lib/storage-classes";
import { useLoaded } from "@/lib/use-loaded";

const loadClasses = () => storageApi.listStorageClasses();

/** Chooses the storage class of new VMs that name none. */
export function DefaultStorageClassField({
  value,
  onChange,
  offered,
  providerType,
}: {
  value: string;
  onChange: (name: string) => void;
  /** The classes that the datacenter offers. An empty list means all. */
  offered: string[];
  providerType?: string;
}) {
  const classes = useLoaded(loadClasses);
  const loadStorages = useCallback(
    () => storageApi.listProviderStorageForStorageClass(value),
    [value]
  );
  const storages = useLoaded(value ? loadStorages : null);
  const local = value ? localStorages(storages.data ?? [], providerType) : [];

  return (
    <div>
      <SelectField
        label="Default storage class"
        value={value}
        onChange={onChange}
        options={defaultClassOptions(classes.data ?? [], offered, value)}
        helperText="For new VMs that name none."
      />
      {local.length > 0 && (
        <p role="status" className="mt-1 text-sm text-warning-700 dark:text-warning-400">
          {local.join(", ")} {local.length === 1 ? "is" : "are"} local to one server. VMs on it stop
          with that server and cannot start on another. Use shared storage in production.
        </p>
      )}
    </div>
  );
}
