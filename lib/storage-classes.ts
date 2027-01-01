import { apiGet } from "@/lib/api";
import type { ProviderStorage, StorageClass } from "@/lib/types/storage";

/** The class that new VMs of the tenant get when they name none, or null if they get no class. */
export async function fetchDefaultStorageClass(
  tenantId: string,
  datacenterId: string
): Promise<string | null> {
  const { effectiveSettings } = await apiGet<{
    effectiveSettings?: { defaultStorageClass?: string | null; storageClasses?: string[] };
  }>(`/api/v1/tenants/${tenantId}/datacenters/${datacenterId}/effective`);
  const { defaultStorageClass, storageClasses = [] } = effectiveSettings ?? {};
  // The API refuses a VM without a class when the tenant cannot use the default.
  const isAllowed =
    storageClasses.length === 0 || storageClasses.includes(defaultStorageClass ?? "");
  return (isAllowed && defaultStorageClass) || null;
}

/** What an administrator can choose as the default of a datacenter. */
export function defaultClassOptions(
  classes: Pick<StorageClass, "name">[],
  offered: string[],
  chosen: string
) {
  const names = classes
    .map(({ name }) => name)
    .filter((name) => offered.length === 0 || offered.includes(name));
  // A choice that no longer fits stays visible, and the API says what is wrong with it.
  if (chosen && !names.includes(chosen)) names.push(chosen);
  return [{ value: "", label: "None" }, ...names.map((name) => ({ value: name, label: name }))];
}

/** The storages of a class that only one server of such a provider can reach. */
export function localStorages(
  storages: Pick<ProviderStorage, "name" | "externalId" | "providerType" | "capabilities">[],
  providerType: string | undefined
): string[] {
  const names = storages
    .filter(
      (storage) =>
        storage.capabilities?.shared === false &&
        (!providerType || storage.providerType?.toLowerCase() === providerType.toLowerCase())
    )
    .map((storage) => storage.name ?? storage.externalId ?? "A storage");
  return [...new Set(names)].sort();
}
