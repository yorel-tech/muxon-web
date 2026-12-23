const PROVIDER_TYPE_LABELS: Record<string, string> = {
  libvirt: "Libvirt",
  proxmox: "Proxmox",
};

export function providerTypeLabel(type: string): string {
  return PROVIDER_TYPE_LABELS[type.toLowerCase()] ?? type;
}
