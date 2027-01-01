import { apiGet } from "@/lib/api";

export interface ServiceInstance {
  id: string;
  service: string;
  /** Name of the container or pod. */
  name: string;
  server: string;
  version: string;
  startedAt: string;
  lastSeenAt: string;
  state: "RUNNING" | "MISSING";
}

export interface DatabaseReplica {
  name: string;
  state?: string | null;
  sync?: string | null;
  lagBytes?: number | null;
}

export interface SystemInstances {
  /** NOT_EXPECTED: this setup has one copy of everything, so there is nothing to lose. */
  redundancy: "NOT_EXPECTED" | "COMPLETE" | "REDUCED";
  services: { service: string; expected: number; running: number }[];
  instances: ServiceInstance[];
  database: {
    expected: number;
    running: number;
    /** False if Muxon's database user may not see the state of the replicas. */
    readable: boolean;
    replicas: DatabaseReplica[];
  };
}

const SERVICES: Record<string, string> = {
  "core-services": "API",
  orchestrator: "Worker",
  "console-proxy": "VM consoles",
};

export const serviceLabel = (service: string) => SERVICES[service] ?? service;

export function fetchSystemInstances(): Promise<SystemInstances> {
  return apiGet<SystemInstances>("/api/v1/system/instances");
}

/** The copies of each server, by name. */
export function byServer(instances: ServiceInstance[]): [string, ServiceInstance[]][] {
  const servers = new Map<string, ServiceInstance[]>();
  for (const copy of instances) {
    servers.set(copy.server, [...(servers.get(copy.server) ?? []), copy]);
  }
  return [...servers].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
}

/** What is missing, in words, such as "Worker: 1 of 2 running (missing on ha2)". */
export function missingCopies({ services, instances, database }: SystemInstances): string[] {
  const missing = services
    .filter(({ running, expected }) => running < expected)
    .map(({ service, running, expected }) => {
      const servers = instances
        .filter((copy) => copy.service === service && copy.state === "MISSING")
        .map((copy) => copy.server);
      const where = servers.length > 0 ? ` (missing on ${[...new Set(servers)].join(", ")})` : "";
      return `${serviceLabel(service)}: ${running} of ${expected} running${where}`;
    });
  if (database.running < database.expected) {
    missing.push(`Database: ${database.running} of ${database.expected} running`);
  }
  return missing;
}
