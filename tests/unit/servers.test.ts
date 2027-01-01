import { describe, expect, it } from "vitest";
import { alertLink, alertTitle, type PlatformAlert } from "@/lib/alerts";
import { byServer, missingCopies, type ServiceInstance, type SystemInstances } from "@/lib/servers";

const copy = (server: string, state: ServiceInstance["state"] = "RUNNING"): ServiceInstance => ({
  id: `${server}-${state}`,
  service: "orchestrator",
  name: "pod",
  server,
  version: "1.2.0",
  startedAt: "2026-12-31T08:00:00Z",
  lastSeenAt: "2026-12-31T09:00:00Z",
  state,
});

const system = (values: Partial<SystemInstances>): SystemInstances => ({
  redundancy: "REDUCED",
  services: [],
  instances: [],
  database: { expected: 3, running: 3, readable: true, replicas: [] },
  ...values,
});

describe("byServer", () => {
  it("puts the copies under their server, in the order of the names", () => {
    const servers = byServer([copy("ha10"), copy("ha2"), copy("ha2", "MISSING")]);
    expect(servers.map(([server, copies]) => [server, copies.length])).toEqual([
      ["ha2", 2],
      ["ha10", 1],
    ]);
  });
});

describe("missingCopies", () => {
  it("is empty when everything runs", () => {
    const services = [{ service: "orchestrator", expected: 2, running: 2 }];
    expect(missingCopies(system({ services }))).toEqual([]);
  });

  it("counts a copy that was stopped on purpose, whose server nobody knows", () => {
    const services = [{ service: "orchestrator", expected: 2, running: 1 }];
    expect(missingCopies(system({ services }))).toEqual(["Worker: 1 of 2 running"]);
  });

  it("names each server once, and the database", () => {
    expect(
      missingCopies(
        system({
          services: [{ service: "orchestrator", expected: 3, running: 1 }],
          instances: [copy("ha1"), copy("ha2", "MISSING"), copy("ha2", "MISSING")],
          database: { expected: 3, running: 2, readable: true, replicas: [] },
        })
      )
    ).toEqual(["Worker: 1 of 3 running (missing on ha2)", "Database: 2 of 3 running"]);
  });
});

describe("the alert about a missing copy", () => {
  it("leads to the servers", () => {
    const alert = {
      rule: "REDUNDANCY_LOST",
      resourceType: "PLATFORM",
      resourceName: "Muxon",
    } as PlatformAlert;
    expect(alertLink(alert)).toBe("/system/servers");
    expect(alertTitle(alert)).toBe("A server or copy is missing: Muxon");
  });
});
