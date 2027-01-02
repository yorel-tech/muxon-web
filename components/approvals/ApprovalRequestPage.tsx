"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { DetailPage } from "@/components/entity-detail/DetailPage";
import { DetailRow, formatDetailDate } from "@/components/entity-detail/DetailRow";
import { ContentComparison } from "@/components/published-blueprints/ContentComparison";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/atoms/card";
import { Textarea } from "@/components/ui/atoms/textarea";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { ContentPageHeader } from "@/components/ui/organisms/content-page-header";
import {
  APPROVERS,
  approveRequest,
  cancelRequest,
  describeRequest,
  describeSize,
  fetchRequest,
  rejectRequest,
  requestsPath,
  STATUSES,
  type ApprovalRequest,
} from "@/lib/approvals";
import { formatMoney } from "@/lib/showback";
import { useLoaded } from "@/lib/use-loaded";

const LINK = "font-medium text-accent-ink hover:underline";

type Decision = "approve" | "reject" | "cancel";

function DecisionDialog({
  decision,
  request,
  path,
  onDone,
  onClose,
}: {
  decision: Decision;
  request: ApprovalRequest;
  path: string;
  /** Called after a refusal too, because the request can have changed. */
  onDone: () => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const after = async (send: Promise<unknown>) => {
    try {
      await send;
    } finally {
      onDone();
    }
  };
  const what = describeRequest(request);

  if (decision === "reject") {
    return (
      <ActionDialog
        title="Reject the request?"
        submitLabel="Reject"
        danger
        submitDisabled={!reason.trim()}
        onSubmit={() => after(rejectRequest(path, request.id, reason.trim()))}
        onClose={onClose}
      >
        <Textarea
          label="Reason"
          aria-label="Reason"
          helperText={`${request.requester} sees it.`}
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          fullWidth
        />
      </ActionDialog>
    );
  }
  if (decision === "cancel") {
    return (
      <ActionDialog
        title="Cancel the request?"
        submitLabel="Cancel the request"
        danger
        onSubmit={() => after(cancelRequest(path, request.id))}
        onClose={onClose}
      >
        <p className="text-sm text-content">
          {request.publication
            ? "The version is not published. The draft stays."
            : `${what} is not carried out.`}{" "}
          You can send it again.
        </p>
      </ActionDialog>
    );
  }
  return (
    <ActionDialog
      title="Approve the request?"
      submitLabel="Approve"
      onSubmit={() => after(approveRequest(path, request.id))}
      onClose={onClose}
    >
      <p className="text-sm text-content">
        {request.publication
          ? "The version is offered at once, and cannot be changed later."
          : `${what} is carried out at once for ${request.requester}. Quota and permissions are checked again.`}
      </p>
    </ActionDialog>
  );
}

function RequestCards({
  request,
  showTenant,
  linkVms,
}: {
  request: ApprovalRequest;
  showTenant: boolean;
  linkVms: boolean;
}) {
  const { result, lease, blueprint, publication } = request;
  const isVm = request.kind.startsWith("VM_") && request.targetId;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>What was asked for</CardTitle>
        </CardHeader>
        <CardContent className="py-2">
          {lease && (
            <>
              <DetailRow label="Expires now" value={formatDetailDate(lease.from)} />
              <DetailRow label="New date" value={formatDetailDate(lease.to)} />
              <DetailRow label="Moved before" value={`${lease.renewals} times`} />
            </>
          )}
          {publication && (
            <>
              <DetailRow label="Blueprint" value={request.targetName} />
              <DetailRow label="What is new" value={publication.notes} />
              <DetailRow
                label="Offered now"
                value={publication.newest ? `Version ${publication.newest.version}` : "Nothing yet"}
              />
            </>
          )}
          {blueprint && (
            <DetailRow
              label="Blueprint"
              value={`${blueprint.name}, version ${blueprint.version}`}
            />
          )}
          {!lease &&
            request.vms.map((vm) => (
              <DetailRow
                key={vm.name}
                label={vm.name}
                value={
                  <>
                    {vm.before && (
                      <span className="block text-console-muted">
                        Before: {describeSize(vm.before)}
                      </span>
                    )}
                    <span className="block">
                      {vm.before && "After: "}
                      {describeSize(vm.after)}
                    </span>
                    {vm.template && <span className="block">Template: {vm.template}</span>}
                  </>
                }
              />
            ))}
          {request.monthlyCost != null && (
            <DetailRow
              label="Estimated cost"
              value={`${formatMoney(request.monthlyCost, request.currency)} per month`}
            />
          )}
          {isVm && linkVms && (
            <DetailRow
              label="VM"
              value={
                <Link href={`/tenant/vms/${request.targetId}`} className={LINK}>
                  {request.targetName}
                </Link>
              }
            />
          )}
          {request.datacenterName && (
            <DetailRow label="Datacenter" value={request.datacenterName} />
          )}
          {showTenant && <DetailRow label="Tenant" value={request.tenantName ?? "Platform"} />}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Approval</CardTitle>
        </CardHeader>
        <CardContent className="py-2">
          <DetailRow
            label="Status"
            value={
              <Badge variant={STATUSES[request.status].variant}>
                {STATUSES[request.status].label}
              </Badge>
            }
          />
          <DetailRow
            label="Why it needs approval"
            value={request.reasons.map((reason) => (
              <span key={reason} className="block">
                {reason}
              </span>
            ))}
          />
          {Boolean(request.notes?.length) && (
            <DetailRow
              label="Notes"
              value={request.notes?.map(({ label, text }) => (
                <span key={`${label}:${text}`} className="block">
                  {label}: {text}
                </span>
              ))}
            />
          )}
          <DetailRow label="Requester" value={request.requester} />
          {request.note && <DetailRow label="Note" value={request.note} />}
          <DetailRow label="Sent" value={formatDetailDate(request.createdAt)} />
          {request.status === "WAITING" && (
            <>
              <DetailRow label="Who decides" value={APPROVERS[request.approver]} />
              <DetailRow label="Ends" value={formatDetailDate(request.expiresAt)} />
            </>
          )}
          {request.decidedAt && (
            <DetailRow
              label="Decided"
              value={[formatDetailDate(request.decidedAt), request.decidedBy]
                .filter(Boolean)
                .join(", ")}
            />
          )}
          {request.decisionReason && <DetailRow label="Reason" value={request.decisionReason} />}
          {result?.error && (
            <DetailRow
              label="Problem"
              value={<span className="text-error-600">{result.error}</span>}
            />
          )}
          {result?.blueprintVersion && (
            <DetailRow label="Result" value={`Published as version ${result.blueprintVersion}`} />
          )}
          {linkVms && !request.targetId && result && result.vmIds.length > 0 && (
            <DetailRow
              label="Result"
              value={result.vmIds.map((id, index) => (
                <Link key={id} href={`/tenant/vms/${id}`} className={`${LINK} block`}>
                  Open {request.vms[index]?.name ?? "the VM"}
                </Link>
              ))}
            />
          )}
        </CardContent>
      </Card>
      {publication?.draft && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              {publication.newest
                ? `Changes against version ${publication.newest.version}`
                : "What is published"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ContentComparison before={publication.newest ?? null} after={publication.draft} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** One approval request, with what the user may do about it. */
export function ApprovalRequestPage({
  id,
  tenantId,
  backHref,
  backLabel,
}: {
  id: string;
  /** Null in the system portal. */
  tenantId: string | null;
  backHref: string;
  backLabel: string;
}) {
  const path = requestsPath(tenantId);
  const load = useCallback(() => fetchRequest(path, id), [path, id]);
  const loaded = useLoaded(load);
  const [decision, setDecision] = useState<Decision | null>(null);

  return (
    <DetailPage what="request" backHref={backHref} backLabel={backLabel} loaded={loaded}>
      {(request) => (
        <>
          <ContentPageHeader
            title={describeRequest(request)}
            actions={
              request.status === "WAITING" && (
                <div className="flex gap-2">
                  {request.canDecide && (
                    <>
                      <Button variant="secondary" onClick={() => setDecision("reject")}>
                        Reject
                      </Button>
                      <Button onClick={() => setDecision("approve")}>Approve</Button>
                    </>
                  )}
                  {request.own && (tenantId || !request.tenantId) && (
                    <Button variant="secondary" onClick={() => setDecision("cancel")}>
                      Cancel request
                    </Button>
                  )}
                </div>
              )
            }
          />
          <RequestCards request={request} showTenant={!tenantId} linkVms={Boolean(tenantId)} />
          {decision && (
            <DecisionDialog
              decision={decision}
              request={request}
              path={path}
              onDone={() => void loaded.reload()}
              onClose={() => setDecision(null)}
            />
          )}
        </>
      )}
    </DetailPage>
  );
}
