"use client";

import { useState } from "react";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { ExpiryField, useLeaseRules } from "@/components/vm/ExpiryField";
import { createStack, stackApi } from "@/lib/api/stacks";
import { newExpiryHint } from "@/lib/lease";
import type { TenantDatacenter } from "@/types/networking";
import type { Stack } from "@/types/stack";

interface DialogProps {
  tenantId: string;
  onClose: () => void;
  onDone: () => void;
}

export function CreateStackDialog({
  tenantId,
  datacenters,
  onClose,
  onDone,
}: DialogProps & { datacenters: TenantDatacenter[] }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [expires, setExpires] = useState("");
  const rules = useLeaseRules(tenantId);
  const [datacenterId, setDatacenterId] = useState(datacenters[0]?.id ?? "");
  return (
    <ActionDialog
      title="Create stack"
      submitLabel="Create stack"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        if (!datacenterId) return "Select a datacenter.";
        await createStack(tenantId, datacenterId, {
          name: name.trim(),
          description: description.trim() || undefined,
          expiresAt: expires ? new Date(expires).toISOString() : undefined,
        });
        onDone();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="web-shop" />
      <SelectField
        label="Datacenter"
        value={datacenterId}
        onChange={setDatacenterId}
        placeholder="Select a datacenter"
        options={datacenters.map(({ id, name }) => ({ value: id, label: name }))}
        helperText="All VMs of a stack run in this datacenter."
      />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
      <ExpiryField
        label="Expiry date (optional)"
        value={expires}
        onChange={setExpires}
        rules={rules}
        hint={newExpiryHint("STACK", rules)}
      />
    </ActionDialog>
  );
}

type OneStackProps = DialogProps & { datacenterId: string; stack: Stack };

export function EditStackDialog({ tenantId, datacenterId, stack, onClose, onDone }: OneStackProps) {
  const [name, setName] = useState(stack.name);
  const [description, setDescription] = useState(stack.description ?? "");
  return (
    <ActionDialog
      title="Edit stack"
      submitLabel="Save"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        await stackApi(tenantId, datacenterId, stack.id).update({
          name: name.trim(),
          description: description.trim(),
        });
        onDone();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
    </ActionDialog>
  );
}

export function DeleteStackDialog({
  tenantId,
  datacenterId,
  stack,
  onClose,
  onDone,
}: OneStackProps) {
  return (
    <ActionDialog
      title={`Delete ${stack.name}?`}
      submitLabel="Delete stack"
      danger
      onClose={onClose}
      onSubmit={async () => {
        await stackApi(tenantId, datacenterId, stack.id).remove();
        onDone();
      }}
    >
      <p className="text-sm text-content">
        Delete the VMs in the stack first. A stack that still has VMs cannot be deleted.
      </p>
    </ActionDialog>
  );
}
