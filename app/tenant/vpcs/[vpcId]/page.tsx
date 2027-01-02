"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { DetailPage } from "@/components/entity-detail/DetailPage";
import { GatewaysTab } from "@/components/networking/GatewaysTab";
import { LoadBalancersTab } from "@/components/networking/LoadBalancersTab";
import { ResourceStatus } from "@/components/networking/ResourceStatus";
import { RoutesTab } from "@/components/networking/RoutesTab";
import { SecurityGroupsTab } from "@/components/networking/SecurityGroupsTab";
import { SubnetsTab } from "@/components/networking/SubnetsTab";
import { VpcTraffic } from "@/components/networking/VpcTraffic";
import { useVpcNetwork } from "@/components/networking/useVpcNetwork";
import { DeleteVpcDialog, VpcFormDialog } from "@/components/networking/VpcDialogs";
import { Button } from "@/components/ui/atoms/button";
import { Tabs } from "@/components/ui/molecules/tabs";
import { useCapabilities } from "@/lib/capabilities-context";
import { useTenantId } from "@/lib/use-tenant-id";

function VpcDetail({ tenantId, vpcId }: { tenantId: string; vpcId: string }) {
  const router = useRouter();
  const { can } = useCapabilities();
  const net = useVpcNetwork(tenantId, vpcId);
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = () => setDialog(null);

  return (
    <DetailPage what="VPC" backHref="/tenant/vpcs" backLabel="VPCs" loaded={net.vpc}>
      {(vpc) => (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="break-all text-2xl font-semibold tracking-tight text-content">
                  {vpc.name}
                </h1>
                <ResourceStatus status={vpc.status} />
              </div>
              <p className="mt-1 break-words text-sm text-console-muted">
                {[vpc.cidr, vpc.description].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="flex gap-2">
              {can("network", "update") && (
                <Button variant="secondary" onClick={() => setDialog("edit")}>
                  Edit
                </Button>
              )}
              {can("network", "delete") && (
                <Button variant="danger" onClick={() => setDialog("delete")}>
                  Delete
                </Button>
              )}
            </div>
          </div>
          <VpcTraffic vpc={vpc} />
          <Tabs
            variant="underline"
            tabs={[
              { id: "subnets", label: "Subnets", content: <SubnetsTab net={net} /> },
              { id: "routes", label: "Routes", content: <RoutesTab net={net} /> },
              { id: "groups", label: "Security groups", content: <SecurityGroupsTab net={net} /> },
              { id: "gateways", label: "Gateways", content: <GatewaysTab net={net} /> },
              { id: "balancers", label: "Load balancers", content: <LoadBalancersTab net={net} /> },
            ]}
          />
          {dialog === "edit" && (
            <VpcFormDialog
              tenantId={tenantId}
              vpc={vpc}
              onClose={close}
              onDone={() => void net.vpc.reload()}
            />
          )}
          {dialog === "delete" && (
            <DeleteVpcDialog
              tenantId={tenantId}
              vpc={vpc}
              onClose={close}
              onDone={() => router.push("/tenant/vpcs")}
            />
          )}
        </>
      )}
    </DetailPage>
  );
}

export default function VpcPage({ params }: { params: Promise<{ vpcId: string }> }) {
  const { vpcId } = use(params);
  const { tenantId } = useTenantId();
  return tenantId ? <VpcDetail tenantId={tenantId} vpcId={vpcId} /> : null;
}
