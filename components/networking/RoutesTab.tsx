"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import type { VpcNetwork } from "@/components/networking/useVpcNetwork";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { LoadError } from "@/components/ui/molecules/load-error";
import { LoadingRows, ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { useCapabilities } from "@/lib/capabilities-context";
import { parseCidr } from "@/lib/cidr";
import { describeError, describeRouteTarget } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { Route, RouteTable } from "@/types/networking";

type TargetType = "INTERNET_GATEWAY" | "NAT_GATEWAY" | "INSTANCE";

const TARGET_TYPES: { value: TargetType; label: string }[] = [
  { value: "INTERNET_GATEWAY", label: "Internet gateway" },
  { value: "NAT_GATEWAY", label: "NAT gateway" },
  { value: "INSTANCE", label: "VM" },
];

function AddRouteDialog({
  net,
  table,
  onClose,
  onDone,
}: {
  net: VpcNetwork;
  table: RouteTable;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [destination, setDestination] = useState("0.0.0.0/0");
  const [targetType, setTargetType] = useState<TargetType>("INTERNET_GATEWAY");
  const [targetId, setTargetId] = useState("");

  const gateway = net.internetGateway.data;
  const targets = {
    INTERNET_GATEWAY: gateway ? [gateway] : [],
    NAT_GATEWAY: net.natGateways.data ?? [],
    INSTANCE: net.vpcVms,
  }[targetType];
  // A VPC has at most one internet gateway, so there is nothing to choose.
  const chosen = targetType === "INTERNET_GATEWAY" ? (gateway?.id ?? "") : targetId;

  const submit = async () => {
    if (!parseCidr(destination)) return "Enter an IPv4 range such as 0.0.0.0/0.";
    if (!chosen) {
      return targets.length === 0
        ? "This VPC has no such target yet. Create it first."
        : "Select a target.";
    }
    await net.api.createRoute(table.id, {
      destinationCidr: destination.trim(),
      targetType,
      targetId: chosen,
    });
    await onDone();
  };

  return (
    <ActionDialog
      title={`Add route to ${table.name}`}
      submitLabel="Add route"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label="Destination"
        value={destination}
        onChange={setDestination}
        helperText="0.0.0.0/0 is everything outside the VPC."
      />
      <SelectField
        label="Send to"
        value={targetType}
        onChange={(next) => {
          setTargetType(next);
          setTargetId("");
        }}
        options={TARGET_TYPES}
      />
      {targetType !== "INTERNET_GATEWAY" && (
        <SelectField
          label="Target"
          value={targetId}
          onChange={setTargetId}
          placeholder={targets.length === 0 ? "None in this VPC" : "Select a target"}
          options={targets.map(({ id, name }) => ({ value: id, label: name }))}
        />
      )}
    </ActionDialog>
  );
}

function RouteTableSection({ net, table }: { net: VpcNetwork; table: RouteTable }) {
  const { can } = useCapabilities();
  const { api } = net;
  const routes = useLoaded(useCallback(() => api.routes(table.id), [api, table.id]));
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Route | null>(null);
  const canEdit = can("network", "editContents");
  const describeTarget = (route: Route) =>
    describeRouteTarget(route, {
      internetGateway: net.internetGateway.data,
      natGateways: net.natGateways.data ?? [],
      vms: net.vpcVms,
    });

  return (
    <section aria-label={`Route table ${table.name}`} className="mb-8">
      <TableIntro
        text={
          <>
            <span className="font-medium text-content">{table.name}</span>
            {table.isMain && " · main table, used by every subnet"}
          </>
        }
        action={
          canEdit && (
            <Button onClick={() => setAdding(true)} leftIcon={<Plus size={16} />}>
              Add route
            </Button>
          )
        }
      />
      <ResourceTable
        what="routes"
        filterPlaceholder="Search by destination"
        loaded={routes}
        emptyMessage="No routes yet"
        labelOf={(row) => row.destinationCidr}
        columns={[
          {
            key: "destinationCidr",
            header: "Destination",
            cell: (row) => <span className="font-medium">{row.destinationCidr}</span>,
          },
          { key: "targetId", header: "Sent to", cell: describeTarget },
        ]}
        actions={(row) =>
          canEdit && row.targetType !== "LOCAL"
            ? [{ label: "Delete", variant: "danger", onClick: () => setDeleting(row) }]
            : []
        }
      />
      {adding && (
        <AddRouteDialog
          net={net}
          table={table}
          onClose={() => setAdding(false)}
          onDone={routes.reload}
        />
      )}
      {deleting && (
        <ActionDialog
          title="Delete route?"
          submitLabel="Delete route"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await api.deleteRoute(table.id, deleting.id);
            await routes.reload();
          }}
        >
          <p className="text-sm text-content">
            Traffic to {deleting.destinationCidr} no longer goes to: {describeTarget(deleting)}.
          </p>
        </ActionDialog>
      )}
    </section>
  );
}

export function RoutesTab({ net }: { net: VpcNetwork }) {
  const tables = useLoaded(net.api.routeTables);
  if (tables.data) {
    return tables.data.map((table) => <RouteTableSection key={table.id} net={net} table={table} />);
  }
  return tables.error ? (
    <LoadError what="route tables" message={describeError(tables.error)} onRetry={tables.reload} />
  ) : (
    <LoadingRows what="route tables" />
  );
}
