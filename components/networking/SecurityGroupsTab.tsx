"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import type { VpcNetwork } from "@/components/networking/useVpcNetwork";
import { Button } from "@/components/ui/atoms/button";
import { ActionDialog } from "@/components/ui/molecules/action-dialog";
import { SelectField, TextField } from "@/components/ui/molecules/form-fields";
import { Modal } from "@/components/ui/molecules/modal";
import { ResourceTable, TableIntro } from "@/components/ui/organisms/resource-table";
import { useCapabilities } from "@/lib/capabilities-context";
import { describePeer, describePorts, ruleFromForm, type RuleForm } from "@/lib/networking";
import { useLoaded } from "@/lib/use-loaded";
import type { SecurityGroup, SecurityGroupRule } from "@/types/networking";

const NEW_RULE: RuleForm = {
  direction: "INGRESS",
  protocol: "TCP",
  ports: "",
  peer: "cidr",
  cidr: "0.0.0.0/0",
  groupId: "",
};

const describeDirection = (rule: SecurityGroupRule) =>
  rule.direction === "INGRESS" ? "Incoming" : "Outgoing";

function CreateGroupDialog({ net, onClose }: { net: VpcNetwork; onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  return (
    <ActionDialog
      title="Create security group"
      submitLabel="Create security group"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) return "Enter a name.";
        await net.api.createSecurityGroup({
          name: name.trim(),
          description: description.trim() || undefined,
        });
        await net.securityGroups.reload();
      }}
    >
      <TextField label="Name" value={name} onChange={setName} placeholder="web-servers" />
      <TextField label="Description (optional)" value={description} onChange={setDescription} />
      <p className="text-sm text-console-muted">
        A new group allows all outgoing traffic and no incoming traffic. Add rules after you create
        it.
      </p>
    </ActionDialog>
  );
}

function AddRuleDialog({
  net,
  group,
  onClose,
  onDone,
}: {
  net: VpcNetwork;
  group: SecurityGroup;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [form, setForm] = useState(NEW_RULE);
  const change = (part: Partial<RuleForm>) => setForm((previous) => ({ ...previous, ...part }));
  const incoming = form.direction === "INGRESS";

  return (
    <ActionDialog
      title={`Add rule to ${group.name}`}
      submitLabel="Add rule"
      onClose={onClose}
      onSubmit={async () => {
        const rule = ruleFromForm(form);
        if (typeof rule === "string") return rule;
        await net.api.createRule(group.id, rule);
        await onDone();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Direction"
          value={form.direction}
          onChange={(direction) => change({ direction })}
          options={[
            { value: "INGRESS", label: "Incoming" },
            { value: "EGRESS", label: "Outgoing" },
          ]}
        />
        <SelectField
          label="Protocol"
          value={form.protocol}
          onChange={(protocol) => change({ protocol })}
          options={[
            { value: "TCP", label: "TCP" },
            { value: "UDP", label: "UDP" },
            { value: "ICMP", label: "ICMP" },
            { value: "ALL", label: "All" },
          ]}
        />
      </div>
      {(form.protocol === "TCP" || form.protocol === "UDP") && (
        <TextField
          label="Ports"
          value={form.ports}
          onChange={(ports) => change({ ports })}
          placeholder="443 or 8000-8100"
          helperText="Leave empty for all ports."
        />
      )}
      <SelectField
        label={incoming ? "Allow from" : "Allow to"}
        value={form.peer}
        onChange={(peer) => change({ peer })}
        options={[
          { value: "cidr", label: "An IPv4 range" },
          { value: "group", label: "VMs of a security group" },
        ]}
      />
      {form.peer === "cidr" ? (
        <TextField
          label="IPv4 range"
          value={form.cidr}
          onChange={(cidr) => change({ cidr })}
          helperText="0.0.0.0/0 is anywhere."
        />
      ) : (
        <SelectField
          label="Security group"
          value={form.groupId}
          onChange={(groupId) => change({ groupId })}
          placeholder="Select a security group"
          options={(net.securityGroups.data ?? []).map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
        />
      )}
    </ActionDialog>
  );
}

function RulesDialog({
  net,
  group,
  onClose,
}: {
  net: VpcNetwork;
  group: SecurityGroup;
  onClose: () => void;
}) {
  const { can } = useCapabilities();
  const { api } = net;
  const rules = useLoaded(useCallback(() => api.rules(group.id), [api, group.id]));
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<SecurityGroupRule | null>(null);
  const canEdit = can("network", "editContents");

  // One dialog at a time: adding and deleting come back to the rules when closed.
  if (adding) {
    return (
      <AddRuleDialog
        net={net}
        group={group}
        onClose={() => setAdding(false)}
        onDone={rules.reload}
      />
    );
  }
  if (deleting) {
    return (
      <ActionDialog
        title="Delete rule?"
        submitLabel="Delete rule"
        danger
        onClose={() => setDeleting(null)}
        onSubmit={async () => {
          await api.deleteRule(group.id, deleting.id);
          await rules.reload();
        }}
      >
        <p className="text-sm text-content">
          VMs in {group.name} stop accepting the traffic that only this rule allows.
        </p>
      </ActionDialog>
    );
  }
  return (
    <Modal isOpen onClose={onClose} title={`Rules of ${group.name}`} size="full">
      <TableIntro
        text="Traffic that no rule allows is blocked."
        action={
          canEdit && (
            <Button onClick={() => setAdding(true)} leftIcon={<Plus size={16} />}>
              Add rule
            </Button>
          )
        }
      />
      <ResourceTable
        what="rules"
        filterPlaceholder="Search by protocol or IPv4 range"
        loaded={rules}
        emptyMessage="No rules, so all traffic is blocked"
        labelOf={(row) => `${describeDirection(row)} ${row.protocol} ${describePorts(row)}`}
        columns={[
          {
            key: "direction",
            header: "Direction",
            cell: describeDirection,
          },
          {
            key: "protocol",
            header: "Protocol",
            cell: (row) => (row.protocol === "ALL" ? "All" : row.protocol),
          },
          { key: "portRangeMin", header: "Ports", cell: describePorts },
          {
            key: "cidr",
            header: "From or to",
            cell: (row) => describePeer(row, net.securityGroups.data ?? []),
          },
        ]}
        actions={(row) =>
          canEdit ? [{ label: "Delete", variant: "danger", onClick: () => setDeleting(row) }] : []
        }
      />
    </Modal>
  );
}

export function SecurityGroupsTab({ net }: { net: VpcNetwork }) {
  const { can } = useCapabilities();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<SecurityGroup | null>(null);
  const [deleting, setDeleting] = useState<SecurityGroup | null>(null);
  const canEdit = can("network", "editContents");

  return (
    <>
      <TableIntro
        text="A security group is a firewall around VMs. Select one or more for a network card when you create a VM."
        action={
          canEdit && (
            <Button onClick={() => setCreating(true)} leftIcon={<Plus size={16} />}>
              Create security group
            </Button>
          )
        }
      />
      <ResourceTable
        what="security groups"
        filterPlaceholder="Search by name or description"
        loaded={net.securityGroups}
        emptyMessage="No security groups yet"
        columns={[
          {
            key: "name",
            header: "Name",
            sortable: true,
            cell: (row) => (
              <button
                type="button"
                onClick={() => setOpen(row)}
                className="text-left font-medium text-accent-ink hover:underline"
              >
                {row.name}
              </button>
            ),
          },
          { key: "description", header: "Description", cell: (row) => row.description || "—" },
        ]}
        actions={(row) => [
          { label: "Rules", onClick: () => setOpen(row) },
          ...(canEdit
            ? [{ label: "Delete", variant: "danger" as const, onClick: () => setDeleting(row) }]
            : []),
        ]}
      />
      {creating && <CreateGroupDialog net={net} onClose={() => setCreating(false)} />}
      {open && <RulesDialog net={net} group={open} onClose={() => setOpen(null)} />}
      {deleting && (
        <ActionDialog
          title={`Delete ${deleting.name}?`}
          submitLabel="Delete security group"
          danger
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            await net.api.deleteSecurityGroup(deleting.id);
            await net.securityGroups.reload();
          }}
        >
          <p className="text-sm text-content">The group and its rules are removed.</p>
        </ActionDialog>
      )}
    </>
  );
}
