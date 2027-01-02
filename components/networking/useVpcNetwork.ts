"use client";

import { useCallback, useMemo } from "react";
import {
  fetchAllPages,
  fetchFloatingIps,
  fetchTenantDatacenters,
  vpcApi,
} from "@/lib/api/networking";
import { useLoaded } from "@/lib/use-loaded";
import { usePoll } from "@/lib/use-poll";
import type { Vm } from "@/types/vm";

const isSettling = (resource: { status: string }) =>
  resource.status === "PENDING" || resource.status === "DELETING";

/** Everything the tabs of one VPC share. Each part loads, and fails, on its own. */
export function useVpcNetwork(tenantId: string, vpcId: string) {
  const api = useMemo(() => vpcApi(tenantId, vpcId), [tenantId, vpcId]);

  const vpc = useLoaded(api.get);
  const subnets = useLoaded(api.subnets);
  const securityGroups = useLoaded(api.securityGroups);
  const internetGateway = useLoaded(api.internetGateway);
  const natGateways = useLoaded(api.natGateways);
  const loadBalancers = useLoaded(api.loadBalancers);
  const datacenters = useLoaded(useCallback(() => fetchTenantDatacenters(tenantId), [tenantId]));
  const vms = useLoaded(
    useCallback(() => fetchAllPages<Vm>(`/api/v1/tenants/${tenantId}/vms`), [tenantId])
  );
  const floatingIps = useLoaded(
    useCallback(async () => {
      const all = await fetchTenantDatacenters(tenantId);
      return (await Promise.all(all.map(({ id }) => fetchFloatingIps(tenantId, id)))).flat();
    }, [tenantId])
  );

  const reloads = [subnets, internetGateway, natGateways, loadBalancers].map((part) => part.reload);
  const settling = [
    ...(subnets.data ?? []),
    ...(natGateways.data ?? []),
    ...(loadBalancers.data ?? []),
    ...(internetGateway.data ? [internetGateway.data] : []),
  ].some(isSettling);
  const [reloadSubnets, reloadInternet, reloadNat, reloadBalancers] = reloads;
  const refresh = useCallback(() => {
    void reloadSubnets();
    void reloadInternet();
    void reloadNat();
    void reloadBalancers();
  }, [reloadSubnets, reloadInternet, reloadNat, reloadBalancers]);
  usePoll(refresh, settling);
  // What works between the subnets can change with each of them, and without a change here.
  usePoll(vpc.reload, settling || vpc.data?.outboundStatus === "PENDING");

  const subnetIds = new Set(subnets.data?.map((subnet) => subnet.id));
  /** VMs with a network card in this VPC. */
  const vpcVms = (vms.data ?? []).filter((vm) =>
    vm.spec?.network?.nics?.some((nic) => nic.subnetId && subnetIds.has(nic.subnetId))
  );
  const usedIpIds = new Set(
    [...(natGateways.data ?? []), ...(loadBalancers.data ?? [])].map((item) => item.floatingIpId)
  );
  /** Floating IPs that a gateway or load balancer in this subnet's datacenter can take. */
  const freeFloatingIps = (subnetId: string) => {
    const datacenterId = subnets.data?.find((subnet) => subnet.id === subnetId)?.datacenterId;
    return (floatingIps.data ?? []).filter(
      (ip) => ip.datacenterId === datacenterId && ip.status === "AVAILABLE" && !usedIpIds.has(ip.id)
    );
  };
  const subnetName = (id: string) => subnets.data?.find((subnet) => subnet.id === id)?.name ?? "—";
  const datacenterName = (id: string) =>
    datacenters.data?.find((datacenter) => datacenter.id === id)?.name ?? "—";
  const ipAddress = (id: string | null | undefined) =>
    floatingIps.data?.find((ip) => ip.id === id)?.ipAddress ?? "—";

  return {
    tenantId,
    api,
    vpc,
    subnets,
    securityGroups,
    internetGateway,
    natGateways,
    loadBalancers,
    datacenters,
    floatingIps,
    vpcVms,
    freeFloatingIps,
    subnetName,
    datacenterName,
    ipAddress,
  };
}

export type VpcNetwork = ReturnType<typeof useVpcNetwork>;
