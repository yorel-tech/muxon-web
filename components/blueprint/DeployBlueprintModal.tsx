"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/molecules/modal";
import { Badge } from "@/components/ui/atoms/badge";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Select } from "@/components/ui/atoms/select";
import {
  BlueprintInputField,
  initialFieldText,
  toInputValue,
} from "@/components/blueprint/BlueprintInputField";
import { FormError } from "@/components/blueprint/FormError";
import {
  deployBlueprint,
  fetchDatacenterGrants,
  fetchProfileChoices,
  fetchSubnetChoices,
  fetchTemplateChoices,
  type DatacenterGrant,
  type ReferenceChoice,
} from "@/lib/api/blueprints";
import { ApprovalNotice, useApprovalNote } from "@/components/approvals/ApprovalNotice";
import { HeldDialog } from "@/components/approvals/HeldDialog";
import { MonthlyEstimate } from "@/components/showback/MonthlyEstimate";
import { useEstimate } from "@/components/showback/useEstimate";
import { blueprintEstimate } from "@/lib/showback";
import { ExpiryField, useLeaseRules } from "@/components/vm/ExpiryField";
import { newExpiryHint } from "@/lib/lease";
import { useVmTasks } from "@/lib/vm-tasks-context";
import type {
  Blueprint,
  BlueprintDeployment,
  BlueprintInputType,
  BlueprintInputValue,
} from "@/types/blueprint";

const STACK_NAME = /^[a-zA-Z0-9]([-a-zA-Z0-9]*[a-zA-Z0-9])?$/;

type Choices = Partial<Record<BlueprintInputType, ReferenceChoice[]>>;

export interface DeployBlueprintModalProps {
  onClose: () => void;
  tenantId: string;
  blueprint: Blueprint;
}

export function DeployBlueprintModal({ onClose, tenantId, blueprint }: DeployBlueprintModalProps) {
  const { follow } = useVmTasks();
  const [grants, setGrants] = useState<DatacenterGrant[] | null>(null);
  const [grantId, setGrantId] = useState("");
  const [stackName, setStackName] = useState("");
  const [expires, setExpires] = useState("");
  const leaseRules = useLeaseRules(tenantId);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(blueprint.inputs.map((input) => [input.name, initialFieldText(input)]))
  );
  const [choices, setChoices] = useState<Choices>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deployment, setDeployment] = useState<BlueprintDeployment | null>(null);

  useEffect(() => {
    let current = true;
    fetchDatacenterGrants(tenantId)
      .then((found) => {
        if (!current) return;
        setGrants(found);
        if (found.length === 1) setGrantId(found[0].id);
      })
      .catch((e) => {
        if (!current) return;
        setGrants([]);
        setError(e instanceof Error ? e.message : "Failed to load the datacenters");
      });
    return () => {
      current = false;
    };
  }, [tenantId]);

  useEffect(() => {
    const grant = grants?.find(({ id }) => id === grantId);
    if (!grant) return;
    let current = true;
    const load = (type: BlueprintInputType, fetchChoices: () => Promise<ReferenceChoice[]>) => {
      if (!blueprint.inputs.some((input) => input.type === type)) return;
      // Without choices the field takes a name or an ID, so a failure does not block the form.
      fetchChoices()
        .catch(() => [])
        .then((found: ReferenceChoice[]) => {
          if (current) setChoices((previous) => ({ ...previous, [type]: found }));
        });
    };
    load("subnet", () => fetchSubnetChoices(tenantId, grant.datacenterId));
    load("template", () => fetchTemplateChoices(tenantId));
    load("profile", () => fetchProfileChoices(tenantId, grant.id));
    return () => {
      current = false;
    };
  }, [tenantId, blueprint, grants, grantId]);

  const changeGrant = (id: string) => {
    setGrantId(id);
    setChoices({});
    // Subnets and profiles belong to a datacenter.
    setValues((previous) => {
      const next = { ...previous };
      for (const { name, type } of blueprint.inputs) {
        if (type === "subnet" || type === "profile") next[name] = "";
      }
      return next;
    });
  };

  const stackNameValid = STACK_NAME.test(stackName);
  const complete =
    grantId !== "" &&
    stackNameValid &&
    blueprint.inputs.every((input) => !input.required || values[input.name] !== "");

  const inputValues = (withSecrets: boolean) => {
    const inputs: Record<string, BlueprintInputValue> = {};
    for (const input of blueprint.inputs) {
      const value = toInputValue(input, values[input.name]);
      if (value !== undefined && (withSecrets || !input.secret)) inputs[input.name] = value;
    }
    return inputs;
  };

  const canEstimate =
    grantId !== "" &&
    blueprint.inputs.every((input) => !input.required || input.secret || values[input.name] !== "");

  const estimate = useEstimate(
    canEstimate
      ? blueprintEstimate(tenantId, blueprint.id, {
          tenantDatacenterGrantId: grantId,
          inputs: inputValues(false),
        })
      : null
  );
  const approval = useApprovalNote(estimate?.approval);

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const handleDeploy = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const result = await deployBlueprint(tenantId, blueprint.id, {
        tenantDatacenterGrantId: grantId,
        stackName,
        ...(expires ? { expiresAt: new Date(expires).toISOString() } : {}),
        ...(approval.note ? { approvalNote: approval.note } : {}),
        inputs: inputValues(true),
      });
      if (result.approval) {
        setDeployment(result);
        return;
      }
      for (const vm of result.vms) {
        if (vm.jobId && vm.status !== "ERROR") {
          follow({ jobId: vm.jobId, jobType: "VM_CREATE", vmId: vm.id, vmName: vm.name });
        }
      }
      setDeployment(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to deploy the blueprint");
    } finally {
      setSubmitting(false);
    }
  };

  if (deployment?.approval) return <HeldDialog held={deployment.approval} onClose={onClose} />;

  if (deployment) {
    return (
      <Modal isOpen onClose={onClose} title={`Stack ${deployment.stackName}`} size="lg">
        <div className="space-y-4">
          <p className="text-sm text-content-secondary">
            {deployment.vms.some((vm) => vm.status === "ERROR")
              ? "The VMs marked Not started could not be created. Delete them before you try again."
              : "The VMs are being created."}
          </p>
          <ul className="divide-y divide-console-separator rounded-lg border border-panel">
            {deployment.vms.map((vm) => (
              <li key={vm.id} className="px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={`/tenant/vms/${vm.id}`}
                    className="font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300"
                  >
                    {vm.name}
                  </Link>
                  <Badge variant={vm.status === "ERROR" ? "error" : "default"}>
                    {vm.status === "ERROR" ? "Not started" : "Creating"}
                  </Badge>
                </div>
                {vm.error && <p className="mt-1 text-error-600">{vm.error}</p>}
              </li>
            ))}
          </ul>
          <div className="flex justify-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen
      onClose={handleClose}
      title={`Deploy ${blueprint.name}`}
      size="lg"
      closeOnOverlayClick={false}
    >
      <div className="space-y-4">
        {grants?.length === 0 && !error ? (
          <p className="text-sm text-console-muted">This tenant has no access to a datacenter.</p>
        ) : (
          <Select
            label="Datacenter"
            aria-label="Datacenter"
            options={(grants ?? []).map((grant) => ({
              value: grant.id,
              label: grant.datacenter?.name ?? grant.datacenterId,
            }))}
            placeholder={grants ? "Select a datacenter" : "Loading…"}
            value={grantId}
            onChange={changeGrant}
            disabled={submitting || !grants}
            fullWidth
          />
        )}
        <Input
          label="Stack name"
          aria-label="Stack name"
          value={stackName}
          onChange={(e) => setStackName(e.target.value)}
          error={
            stackName && !stackNameValid
              ? "Use letters, digits and hyphens, and start and end with a letter or digit."
              : undefined
          }
          helperText={
            stackName && !stackNameValid
              ? "Use letters, digits and hyphens, and start and end with a letter or digit."
              : "VM names start with the stack name unless the blueprint names them."
          }
          disabled={submitting}
          fullWidth
          required
        />
        {blueprint.inputs.map((input) => (
          <BlueprintInputField
            key={input.name}
            input={input}
            value={values[input.name]}
            onChange={(value) => setValues((previous) => ({ ...previous, [input.name]: value }))}
            choices={choices[input.type] ?? []}
            disabled={submitting}
          />
        ))}
        <ExpiryField
          label="Expiry date (optional)"
          value={expires}
          onChange={setExpires}
          rules={leaseRules}
          hint={newExpiryHint("STACK", leaseRules)}
          disabled={submitting}
        />
        <MonthlyEstimate estimate={estimate} />
        <ApprovalNotice
          forecast={estimate?.approval}
          note={approval.text}
          onNoteChange={approval.setText}
          disabled={submitting}
        />
        <FormError message={error} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={() => void handleDeploy()} disabled={submitting || !complete}>
            {submitting ? "Sending…" : approval.isNeeded ? "Request approval" : "Deploy"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
