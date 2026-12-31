"use client";

import { use, useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DetailPage } from "@/components/entity-detail/DetailPage";
import { formatDetailDate } from "@/components/entity-detail/DetailRow";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { DeleteStackDialog, EditStackDialog } from "@/components/stacks/StackDialogs";
import { Button } from "@/components/ui/atoms/button";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { ExpiryModal } from "@/components/vm/ExpiryModal";
import { ExpiryNotice } from "@/components/vm/ExpiryNotice";
import { VmStatusBadge } from "@/components/vm/VmStatusBadge";
import { fetchTenantDatacenters } from "@/lib/api/networking";
import { fetchStackBlueprint } from "@/lib/api/published-blueprints";
import { stackApi } from "@/lib/api/stacks";
import { stackPath } from "@/lib/lease";
import { useCapabilities } from "@/lib/capabilities-context";
import { useProductInfo } from "@/lib/product-info-context";
import { PUBLISHED_BLUEPRINTS } from "@/lib/published-blueprints";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
import { useTenantId } from "@/lib/use-tenant-id";
import { vmSizeLabel } from "@/lib/vm";
import { useOnVmTaskEnd } from "@/lib/vm-tasks-context";

interface StackDetailProps {
  tenantId: string;
  datacenterId: string;
  stackId: string;
}

function StackDetail({ tenantId, datacenterId, stackId }: StackDetailProps) {
  const router = useRouter();
  const { can } = useCapabilities();
  const api = useMemo(
    () => stackApi(tenantId, datacenterId, stackId),
    [tenantId, datacenterId, stackId]
  );
  const stack = useLoaded(api.get);
  const vms = useLoaded(api.vms);
  const datacenters = useLoaded(useCallback(() => fetchTenantDatacenters(tenantId), [tenantId]));
  usePoll(vms.reload, vms.data?.some((vm) => vm.current_task) ?? false);
  useOnVmTaskEnd(vms.reload);
  const hasPublished = useProductInfo().hasCapability(PUBLISHED_BLUEPRINTS);
  const loadBlueprint = useCallback(
    () => fetchStackBlueprint(tenantId, stackId),
    [tenantId, stackId]
  );
  const blueprint = useLoaded(hasPublished ? loadBlueprint : null).data;
  const [dialog, setDialog] = useState<"edit" | "expiry" | "delete" | null>(null);
  const datacenter = datacenters.data?.find(({ id }) => id === datacenterId)?.name;

  return (
    <DetailPage what="stack" backHref="/tenant/stacks" backLabel="stacks" loaded={stack}>
      {(data) => {
        const dialogProps = {
          tenantId,
          datacenterId,
          stack: data,
          onClose: () => setDialog(null),
        };
        return (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="break-all text-2xl font-semibold tracking-tight text-content">
                    {data.name}
                  </h1>
                  <ResourceStatus status={data.status} />
                </div>
                <p className="mt-1 break-words text-sm text-console-muted">
                  {[
                    datacenter,
                    data.description,
                    `Created ${formatDetailDate(data.createdAt)}`,
                    data.lease && `Expires ${formatDetailDate(data.lease.expiresAt)}`,
                    blueprint && `From blueprint ${blueprint.name}, version ${blueprint.version}`,
                    blueprint?.latestVersion &&
                      blueprint.latestVersion > blueprint.version &&
                      `New stacks get version ${blueprint.latestVersion}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex gap-2">
                {can("stack", "create") && (
                  <Button variant="secondary" onClick={() => setDialog("expiry")}>
                    {data.lease ? "Change expiry date" : "Set expiry date"}
                  </Button>
                )}
                {can("stack", "update") && (
                  <Button variant="secondary" onClick={() => setDialog("edit")}>
                    Edit
                  </Button>
                )}
                {can("stack", "delete") && (
                  <Button variant="danger" onClick={() => setDialog("delete")}>
                    Delete
                  </Button>
                )}
              </div>
            </div>
            {data.lease && <ExpiryNotice lease={data.lease} kind="STACK" />}
            <TableIntro text="VMs in this stack. To add one, select the stack when you create the VM." />
            <ResourceTable
              what="VMs"
              filterPlaceholder="Search by name or IP address"
              loaded={vms}
              emptyMessage="No VMs in this stack yet"
              columns={[
                {
                  key: "name",
                  header: "Name",
                  sortable: true,
                  cell: (row) => (
                    <Link
                      href={`/tenant/vms/${row.id}`}
                      className="font-medium text-content hover:text-accent-ink hover:underline"
                    >
                      {row.name}
                    </Link>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  cell: (row) => <VmStatusBadge vm={row} stacked />,
                },
                { key: "size", header: "Size", cell: (row) => vmSizeLabel(row.spec) ?? "—" },
                {
                  key: "ip_addresses",
                  header: "IP address",
                  cell: (row) => row.ip_addresses?.join(", ") || "—",
                },
                {
                  key: "createdAt",
                  header: "Created",
                  sortable: true,
                  cell: (row) => formatDetailDate(row.createdAt),
                },
              ]}
            />
            {dialog === "edit" && (
              <EditStackDialog {...dialogProps} onDone={() => void stack.reload()} />
            )}
            {dialog === "expiry" && (
              <ExpiryModal
                tenantId={tenantId}
                kind="STACK"
                name={data.name}
                path={stackPath(tenantId, datacenterId, stackId)}
                lease={data.lease}
                onClose={() => setDialog(null)}
                onSaved={() => {
                  void stack.reload();
                  void vms.reload();
                }}
              />
            )}
            {dialog === "delete" && (
              <DeleteStackDialog {...dialogProps} onDone={() => router.push("/tenant/stacks")} />
            )}
          </>
        );
      }}
    </DetailPage>
  );
}

export default function StackPage({
  params,
}: {
  params: Promise<{ datacenterId: string; stackId: string }>;
}) {
  const { datacenterId, stackId } = use(params);
  const { tenantId } = useTenantId();
  return tenantId ? (
    <StackDetail tenantId={tenantId} datacenterId={datacenterId} stackId={stackId} />
  ) : null;
}
