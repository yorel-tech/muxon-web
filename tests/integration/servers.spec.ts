import type { ServiceInstance, SystemInstances } from "@/lib/servers";
import { expect, test } from "./console";

const copy = (
  service: string,
  server: string,
  state: ServiceInstance["state"] = "RUNNING"
): ServiceInstance => ({
  id: `${service}-${server}`,
  service,
  name: `${service}-7d9f-${server}`,
  server,
  version: "1.2.0",
  startedAt: "2026-12-31T08:00:00Z",
  lastSeenAt: "2026-12-31T09:00:00Z",
  state,
});

const COMPLETE: SystemInstances = {
  redundancy: "COMPLETE",
  services: [
    { service: "console-proxy", expected: 2, running: 2 },
    { service: "core-services", expected: 2, running: 2 },
    { service: "orchestrator", expected: 2, running: 2 },
  ],
  instances: [
    copy("core-services", "ha1"),
    copy("core-services", "ha2"),
    copy("orchestrator", "ha2"),
    copy("orchestrator", "ha3"),
    copy("console-proxy", "ha1"),
    copy("console-proxy", "ha3"),
  ],
  database: {
    expected: 3,
    running: 3,
    readable: true,
    replicas: [
      { name: "muxon-db-2", state: "streaming", sync: "quorum", lagBytes: 0 },
      { name: "muxon-db-3", state: "streaming", sync: "quorum", lagBytes: 2048 },
    ],
  },
};

/** ha3 has lost its power. */
const REDUCED: SystemInstances = {
  ...COMPLETE,
  redundancy: "REDUCED",
  services: [
    { service: "console-proxy", expected: 2, running: 1 },
    { service: "core-services", expected: 2, running: 2 },
    { service: "orchestrator", expected: 2, running: 1 },
  ],
  instances: COMPLETE.instances.map((item) =>
    item.server === "ha3" ? { ...item, state: "MISSING" } : item
  ),
  database: { ...COMPLETE.database, running: 2, replicas: [COMPLETE.database.replicas[0]] },
};

const ONE_SERVER: SystemInstances = {
  redundancy: "NOT_EXPECTED",
  services: COMPLETE.services.map((service) => ({ ...service, expected: 1, running: 1 })),
  instances: [
    copy("core-services", "muxon.example.com"),
    copy("orchestrator", "muxon.example.com"),
    copy("console-proxy", "muxon.example.com"),
  ],
  database: { expected: 1, running: 1, readable: true, replicas: [] },
};

test("says that a server can be lost, and names what is missing once one is", async ({
  page,
  core,
}) => {
  await core.reset({ instances: COMPLETE });
  await page.goto("/system/dashboard");
  await page.getByRole("link", { name: "Servers", exact: true }).click();

  await expect(page.getByText("Muxon can lose a server.")).toBeVisible();
  await expect(page.getByRole("region", { name: "ha3" }).getByText("Running")).toHaveCount(2);
  await expect(page.getByRole("row", { name: /muxon-db-3/ })).toContainText("2.00 KB");

  await core.put("/test/instances", REDUCED);
  await page.reload();

  const status = page.getByRole("status").filter({ hasText: "may not survive" });
  await expect(status).toContainText("Worker: 1 of 2 running (missing on ha3)");
  await expect(status).toContainText("VM consoles: 1 of 2 running (missing on ha3)");
  await expect(status).toContainText("Database: 2 of 3 running");
  await expect(status).not.toContainText("API");
  await expect(page.getByRole("region", { name: "ha3" }).getByText("Missing")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "ha1" }).getByText("Missing")).toHaveCount(0);
});

test("lists the services of one server without a warning", async ({ page, core }) => {
  await core.reset({ instances: ONE_SERVER });
  await page.goto("/system/servers");

  const server = page.getByRole("region", { name: "muxon.example.com" });
  await expect(server.getByRole("row")).toHaveCount(4);
  await expect(page.getByText("may not survive")).toHaveCount(0);
  await expect(page.getByText("Database replicas")).toHaveCount(0);
});

test("says why the servers could not be loaded", async ({ page, core }) => {
  await core.reset();
  await page.goto("/system/servers");
  await expect(page.getByText("The database does not answer")).toBeVisible();

  await core.put("/test/instances", ONE_SERVER);
  await page.getByRole("button", { name: /retry|try again/i }).click();
  await expect(page.getByRole("region", { name: "muxon.example.com" })).toBeVisible();
});
