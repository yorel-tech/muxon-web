"use client";

import { useCallback, useState } from "react";
import { Checkbox } from "@/components/ui/atoms/checkbox";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { TextField } from "@/components/ui/molecules/form-fields";
import { createVpc, fetchOutboundBlock, vpcApi } from "@/lib/api/networking";
import { vpcCidrError } from "@/lib/cidr";
import { OUTBOUND_BLOCKS } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { Vpc } from "@/types/networking";

interface VpcDialogProps {
  tenantId: string;
  onClose: () => void;
  onDone: () => void;
}

/** Creates a VPC, or changes an existing one. */
export function VpcFormDialog({ tenantId, vpc, onClose, onDone }: VpcDialogProps & { vpc?: Vpc }) {
  const [name, setName] = useState(vpc?.name ?? "");
  const [cidr, setCidr] = useState(vpc?.cidr ?? "10.0.0.0/16");
  const [description, setDescription] = useState(vpc?.description ?? "");
  const [outboundAccess, setOutboundAccess] = useState(vpc?.outboundAccess ?? false);
  const vpcId = vpc?.id;
  const block = useLoaded(
    useCallback(() => fetchOutboundBlock(tenantId, vpcId), [tenantId, vpcId])
  ).data;

  const submit = async () => {
    if (!name.trim()) return "Enter a name.";
    const common = { name: name.trim(), description: description.trim(), outboundAccess };
    if (vpc) {
      await vpcApi(tenantId, vpc.id).update(common);
    } else {
      const problem = vpcCidrError(cidr);
      if (problem) return problem;
      await createVpc(tenantId, { ...common, cidr: cidr.trim() });
    }
    onDone();
  };

  return (
    <ActionDialog
      title={vpc ? "Edit VPC" : "Create VPC"}
      submitLabel={vpc ? "Save" : "Create VPC"}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="production" />
      <TextField
        label="IPv4 range"
        value={cidr}
        onChange={setCidr}
        disabled={Boolean(vpc)}
        helperText={
          vpc
            ? "The range cannot be changed."
            : "A private range. Its subnets are cut out of it, and it cannot be changed later."
        }
      />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
      <Checkbox
        label="VMs can reach external networks"
        helperText={
          block
            ? OUTBOUND_BLOCKS[block]
            : "Nobody outside can reach the VMs without a public IP. The VMs need none for this."
        }
        checked={outboundAccess}
        // Turning it off always works.
        disabled={Boolean(block) && !outboundAccess}
        onChange={(event) => setOutboundAccess(event.target.checked)}
      />
    </ActionDialog>
  );
}

export function DeleteVpcDialog({ tenantId, vpc, onClose, onDone }: VpcDialogProps & { vpc: Vpc }) {
  return (
    <ActionDialog
      title={`Delete ${vpc.name}?`}
      submitLabel="Delete VPC"
      danger
      onClose={onClose}
      onSubmit={async () => {
        await vpcApi(tenantId, vpc.id).remove();
        onDone();
      }}
    >
      <p className="text-sm text-content">
        Its route tables, security groups and gateways are deleted with it. Delete the subnets
        first.
      </p>
    </ActionDialog>
  );
}
