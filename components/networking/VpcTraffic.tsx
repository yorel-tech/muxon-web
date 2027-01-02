import { outboundText, trafficProblem } from "@/lib/networking";
import type { Vpc } from "@/types/networking";

/** Whether VMs of the VPC reach external networks, and what does not work at the moment. */
export function VpcTraffic({ vpc }: { vpc: Vpc }) {
  const problem = trafficProblem(vpc);
  return (
    <div className="mb-6 space-y-3 text-sm">
      <p className="text-console-muted">
        External networks: <span className="font-medium text-content">{outboundText(vpc)}</span>
      </p>
      {problem && (
        <p role="alert" className="rounded-lg bg-warning-50 px-3 py-2 text-warning-700">
          {problem}
        </p>
      )}
    </div>
  );
}
