"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { LoadError } from "@/components/ui/molecules/load-error";
import { DataRegion } from "@/components/ui/organisms/data-region";
import { Table, type Column } from "@/components/ui/organisms/table";
import { describeError } from "@/lib/networking";
import {
  canFix,
  describeCause,
  describeCopies,
  describeFix,
  describeRule,
  fetchNoncompliantVms,
  fixVms,
  type NoncompliantVm,
} from "@/lib/noncompliant-vms";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";

/** The VMs that are not where the rules want them, each with a way to move it there. */
export function NoncompliantVms({
  datacenterId,
  canMove,
  rules,
  onCount,
}: {
  datacenterId: string;
  canMove: boolean;
  /** Loads the list again when this changes, because other rules can be broken then. */
  rules?: unknown;
  /** Called with the number of VMs each time the list is loaded. */
  onCount?: (count: number) => void;
}) {
  const load = useCallback(
    () => fetchNoncompliantVms(datacenterId, canMove),
    [datacenterId, canMove]
  );
  const { data, error, reload } = useLoaded(load);
  const [fixing, setFixing] = useState<NoncompliantVm[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  usePoll(reload, Boolean(data?.items.some(({ openMove }) => openMove?.state === "RUNNING")));
  const lastRules = useRef(rules);
  useEffect(() => {
    if (lastRules.current !== rules) void reload();
    lastRules.current = rules;
  }, [rules, reload]);
  const count = data?.items.length;
  useEffect(() => {
    if (count != null) onCount?.(count);
  }, [count, onCount]);

  const columns: Column<NoncompliantVm>[] = [
    {
      key: "vmName",
      header: "VM",
      sortable: true,
      cell: (vm) => (
        <div>
          <p className="font-medium text-content">{vm.vmName}</p>
          <p className="text-xs text-console-muted">{vm.tenantName}</p>
        </div>
      ),
    },
    { key: "node", header: "Server", cell: (vm) => vm.node.name },
    {
      key: "state",
      header: "State",
      sortable: true,
      cell: (vm) =>
        vm.state === "NOT_COMPLIANT" ? (
          <Badge variant="error">Not compliant</Badge>
        ) : (
          <Badge variant="warning">Preference not met</Badge>
        ),
    },
    {
      key: "rules",
      header: "Breaks",
      cell: (vm) =>
        vm.rules.map((rule) => (
          <span key={`${rule.kind}/${rule.name}`} className="block whitespace-normal">
            {describeRule(rule)}
          </span>
        )),
    },
    {
      key: "cause",
      header: "Cause",
      cell: (vm) => (
        <div>
          <p className="whitespace-normal">{describeCause(vm)}</p>
          <p className="text-xs text-console-muted">since {formatDetailDate(vm.since)}</p>
        </div>
      ),
    },
    ...(canMove
      ? [
          {
            key: "fix",
            header: "Fix",
            cell: (vm: NoncompliantVm) => (
              <div className="flex items-center justify-between gap-3">
                <span className="max-w-xs whitespace-normal">{describeFix(vm)}</span>
                {canFix(vm) && (
                  <Button size="sm" aria-label={`Fix ${vm.vmName}`} onClick={() => setFixing([vm])}>
                    Fix
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <section aria-label="VMs that break a rule">
      <div className="mb-3">
        <h2 className="text-lg font-semibold text-content">VMs that break a rule</h2>
        <p className="text-sm text-console-muted">
          They are not on a server where their placement group, policy or CPU type wants them. Muxon
          moves them when you choose Fix.
        </p>
      </div>
      {problems.length > 0 && (
        <div role="alert" className="mb-3 text-sm text-error-600">
          {problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
      )}
      {data?.fixError && (
        <p role="alert" className="mb-3 text-sm text-error-600">
          Muxon could not check where the VMs can move to: {data.fixError}
        </p>
      )}
      {!data && error ? (
        <LoadError what="the VMs" message={describeError(error)} onRetry={reload} />
      ) : !data ? (
        <div className="flex justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-console-muted" />
        </div>
      ) : (
        <DataRegion>
          <Table
            itemLabel="VMs"
            columns={columns}
            data={data.items}
            getRowId={(vm: NoncompliantVm) => vm.vmId}
            emptyMessage="Every VM is where its rules want it."
            bulkActions={
              canMove && data.items.some(canFix)
                ? (rows: NoncompliantVm[], clear) => (
                    <Button
                      size="sm"
                      disabled={!rows.some(canFix)}
                      onClick={() => {
                        setFixing(rows.filter(canFix));
                        clear();
                      }}
                    >
                      Fix selected
                    </Button>
                  )
                : undefined
            }
          />
        </DataRegion>
      )}
      {fixing && (
        <ActionDialog
          title={fixing.length === 1 ? `Fix ${fixing[0].vmName}?` : `Fix ${fixing.length} VMs?`}
          submitLabel={fixing.length === 1 ? "Move the VM" : "Move the VMs"}
          onSubmit={async () => {
            setProblems(await fixVms(datacenterId, fixing));
            await reload();
          }}
          onClose={() => setFixing(null)}
        >
          <ul className="space-y-1 text-sm text-content">
            {fixing.map((vm) => (
              <li key={vm.vmId}>
                <span className="font-medium">{vm.vmName}</span>: {describeFix(vm)}
              </li>
            ))}
          </ul>
          <p className="text-sm text-console-muted">{describeCopies(fixing)}</p>
        </ActionDialog>
      )}
    </section>
  );
}
