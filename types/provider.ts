// Enhanced Provider interface with HATEOAS support
export interface Link {
  rel: string;
  href: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  title: string;
  enabled: boolean;
  reason?: string;
}

export type ProviderStatus = "ACTIVE" | "INACTIVE" | "ERROR" | "CONNECTING" | "DISCONNECTED";

/** Another node of the provider's Proxmox cluster, used when the endpoint does not answer. */
export interface AdditionalEndpoint {
  endpoint: string;
  tlsFingerprint?: string;
}

/** A node as Proxmox reports it. */
export interface NodeAddress {
  node: string;
  endpoint: string;
  online: boolean;
  inUse: boolean;
}

/** Provider as returned by `/api/v1/providers` and `/api/v1/providers/{id}`. */
export interface Provider extends Record<string, any> {
  id: string;
  name: string;
  type: string;
  status: ProviderStatus;
  endpoint?: string;
  additionalEndpoints?: AdditionalEndpoint[];
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  capabilities?: {
    supportedCpuTypes?: string[];
    supportedStorageClasses?: string[];
    supportedNetworkTypes?: string[];
    supportedOsTypes?: string[];
  };
  _links: Link[]; // HATEOAS links array
}

// Extended interfaces for hierarchical navigation
export interface NodeCluster extends Record<string, any> {
  id: string;
  name: string;
  providerId?: string;
  description?: string;
}

export interface Node extends Record<string, any> {
  id: string;
  name: string;
  cluster?: { id: string; name?: string };
  provider?: { id: string; name?: string };
  role?: string;
  status?: "UNKNOWN" | "READY" | "DOWN" | "MAINTENANCE";
  resources?: {
    cpu?: { total?: number; available?: number };
    memory?: { totalMb?: number; availableMb?: number };
    storage?: { totalGb?: number; availableGb?: number };
  };
  lastSeenAt?: string;
}

// Breadcrumb navigation interface
export interface BreadcrumbItem {
  label: string;
  href?: string;
  active?: boolean;
  disabled?: boolean;
}
