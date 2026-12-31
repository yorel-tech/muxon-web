import { afterEach, describe, expect, it, vi } from "vitest";
import { policyError, policyFromJob } from "@/components/backups/BackupPolicyModal";
import { copyName } from "@/components/backups/RestoreDialog";
import { apiGet } from "@/lib/api";
import { describeRequest } from "@/lib/approvals";
import {
  describeRetention,
  describeSchedule,
  fetchBackupClusters,
  policiesFor,
  startTogether,
  type BackupCluster,
  type BackupOptions,
  type BackupPolicyInput,
  type OtherJob,
} from "@/lib/backups";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

const CLUSTER: BackupCluster = {
  id: "c-1",
  name: "Main",
  nodes: [],
  otherJobs: [],
  storages: [
    { name: "nas", type: "nfs", backupServer: false, missingRights: [] },
    { name: "pbs", type: "pbs", backupServer: true, missingRights: [] },
    { name: "local", type: "dir", backupServer: false, missingRights: [], problem: "One node" },
  ],
};
const job = (values: Partial<OtherJob>): OtherJob => ({
  id: "backup-1",
  enabled: true,
  allGuests: false,
  vms: [],
  ...values,
});

describe("wording", () => {
  it("says when a policy runs", () => {
    expect(describeSchedule({ kind: "HOURLY", everyHours: 1 })).toBe("Every hour");
    expect(describeSchedule({ kind: "HOURLY", everyHours: 6 })).toBe("Every 6 hours");
    expect(describeSchedule({ kind: "DAILY", time: "02:30" })).toBe("Every day at 02:30");
    expect(
      describeSchedule({ kind: "WEEKLY", time: "02:30", days: ["SUNDAY", "MONDAY", "FRIDAY"] })
    ).toBe("Every Monday, Friday and Sunday at 02:30");
  });

  it("says what a policy keeps", () => {
    expect(describeRetention({ managedBy: "MUXON", keepLast: 3 })).toBe("Keeps the newest 3");
    expect(
      describeRetention({ managedBy: "MUXON", keepDaily: 7, keepWeekly: 4, keepYearly: null })
    ).toBe("Keeps 7 daily and 4 weekly");
    expect(describeRetention({ managedBy: "STORAGE", keepDaily: 7 })).toBe(
      "The backup server decides"
    );
  });

  it("names a held restore", () => {
    expect(describeRequest({ kind: "VM_RESTORE", targetName: "web" })).toBe(
      "New VM web from a backup"
    );
  });

  it("keeps the name of a copy short enough", () => {
    expect(copyName("web-1")).toBe("web-1-restored");
    expect(copyName("a".repeat(63))).toHaveLength(63);
    expect(copyName(`${"a".repeat(53)}-bcd`)).toBe(`${"a".repeat(53)}-restored`);
  });
});

describe("startTogether", () => {
  const daily = { kind: "DAILY", time: "06:00" } as const;
  it.each([
    [{ kind: "DAILY", time: "06:00" }, true],
    [{ kind: "DAILY", time: "06:01" }, false],
    [{ kind: "HOURLY", everyHours: 6 }, true],
    [{ kind: "HOURLY", everyHours: 4 }, false],
    [{ kind: "WEEKLY", time: "06:00", days: ["MONDAY"] }, true],
  ] as const)("%o with a daily run at 06:00: %s", (other, expected) => {
    expect(startTogether(daily, other as never)).toBe(expected);
    expect(startTogether(other as never, daily)).toBe(expected);
  });

  it("compares the days of the week", () => {
    const on = (day: "MONDAY" | "TUESDAY") =>
      ({ kind: "WEEKLY", time: "06:00", days: [day] }) as const;
    expect(startTogether(on("MONDAY") as never, on("TUESDAY") as never)).toBe(false);
  });
});

describe("policyFromJob", () => {
  it("takes the schedule, retention and storage of the job", () => {
    const schedule = { kind: "HOURLY", everyHours: 4 } as const;
    const policy = policyFromJob(
      job({ comment: "Old", policySchedule: schedule, storage: "nas", retention: { daily: 3 } }),
      CLUSTER
    );
    expect(policy).toMatchObject({
      name: "Old",
      schedule,
      retention: { managedBy: "MUXON", keepDaily: 3 },
      targets: [{ clusterId: "c-1", storage: "nas" }],
    });
    expect(policy.retention.keepWeekly).toBeUndefined();
  });

  it("leaves retention to a backup server when the job has none", () => {
    expect(policyFromJob(job({ storage: "pbs" }), CLUSTER).retention).toEqual({
      managedBy: "STORAGE",
    });
  });

  it("does not take a storage that cannot be used", () => {
    expect(policyFromJob(job({ storage: "local" }), CLUSTER).targets).toEqual([]);
  });
});

describe("policyError", () => {
  const good: BackupPolicyInput = {
    name: "Nightly",
    enabled: true,
    schedule: { kind: "DAILY", time: "02:00" },
    retention: { managedBy: "MUXON", keepDaily: 7 },
    targets: [{ clusterId: "c-1", storage: "nas" }],
    daysAfterDeletion: 30,
  };
  it("accepts a complete policy", () => {
    expect(policyError(good)).toBeNull();
    expect(policyError({ ...good, retention: { managedBy: "STORAGE" } })).toBeNull();
  });
  it.each([
    [{ name: " " }, /name/],
    [{ schedule: { kind: "DAILY", time: "" } }, /time/],
    [{ schedule: { kind: "WEEKLY", time: "02:00", days: [] } }, /day/],
    [{ retention: { managedBy: "MUXON", keepDaily: null } }, /how many/],
    [{ targets: [] }, /storage/],
  ])("refuses %o", (values, message) => {
    expect(policyError({ ...good, ...values } as BackupPolicyInput)).toMatch(message);
  });
});

describe("policiesFor", () => {
  const policy = (id: string, datacenterAccessIds: string[]) => ({
    id,
    name: id,
    enabled: true,
    schedule: { kind: "DAILY" as const, time: "02:00" },
    retention: { managedBy: "MUXON" as const, keepLast: 1 },
    datacenterAccessIds,
  });
  const options: BackupOptions = {
    policies: [policy("a", ["dc-1"]), policy("b", ["dc-1", "dc-2"])],
    defaultPolicyId: "a",
    allowNoPolicy: true,
    maxManualBackups: 5,
  };

  it("offers what works in the datacenter", () => {
    expect(policiesFor(options, "dc-1").policies.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(policiesFor(options, "dc-1").defaultId).toBe("a");
    expect(policiesFor(options, "dc-2").policies.map(({ id }) => id)).toEqual(["b"]);
    expect(policiesFor(options, "dc-2").defaultId).toBe("");
    expect(policiesFor(null, "dc-1")).toEqual({ policies: [], defaultId: "" });
  });
});

describe("fetchBackupClusters", () => {
  it("keeps the other clusters when one cannot be read", async () => {
    vi.mocked(apiGet).mockImplementation(async (path) => {
      if (String(path).endsWith("/backup-clusters")) {
        return [
          { id: "c-1", name: "Main" },
          { id: "c-2", name: "Lab" },
        ];
      }
      if (String(path).endsWith("c-1")) return CLUSTER;
      throw new Error("Timed out");
    });
    const clusters = await fetchBackupClusters();
    expect(clusters[0]).toEqual(CLUSTER);
    expect(clusters[1]).toMatchObject({ id: "c-2", name: "Lab", error: "Timed out", storages: [] });
  });
});
